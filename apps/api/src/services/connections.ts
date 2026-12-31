/**
 * Asking for a connection, answering, and what an acceptance opens
 * (Docs/product/connections.md, slice 3).
 */
import { and, eq, gt, isNull, ne, sql } from "drizzle-orm";
import type {
  ChatMessage,
  ConnectionRequestBlocker,
  MyConnectionsResponse,
  MyConnectionsState,
  SharedContext,
  UserConnectionResponse,
} from "@allaboard/types";

import type { AppDatabase } from "../db/client.js";
import { conversationParticipants, memberConnections, messages, users } from "../db/schema.js";
import {
  CONNECTION_NOTE_MIN,
  CONNECTION_REQUESTS_PER_DAY,
  CONNECTIONS_PAGE_SIZE,
  countRecentConnectionRequests,
  findConnection,
  loadCrew,
  loadSentRequests,
  loadWaitingRequests,
  lockPair,
  pairState,
  type ConnectionRow,
} from "../lib/connections.js";
import { directKeyFor } from "../lib/direct-key.js";
import { Refusal, type Tx } from "../lib/project-change.js";
import { broadcastChatEvent, broadcastChatMessage, broadcastInboxChanged } from "./chat-broadcast.js";
import { canSendWith, loadBlockState } from "./chat-safety.js";
import {
  findDirectConversation,
  findOrCreateDirectConversation,
  insertMessage,
} from "./conversations.js";
import { canContactFirst, loadSharedContexts, setRequestState } from "./message-requests.js";

type Other = Pick<typeof users.$inferSelect, "id" | "contactPolicy">;

/** What does not depend on the request: read before the transaction. */
type Terms = { context?: SharedContext; contactAllowed: boolean };

async function loadTerms(db: AppDatabase, viewerId: string, other: Other): Promise<Terms> {
  const [contexts, contactAllowed] = await Promise.all([
    loadSharedContexts(db, viewerId, [other.id]),
    canContactFirst(db, other, viewerId),
  ]);
  return { context: contexts.get(other.id), contactAllowed };
}

/** The two members, for the profile of `other`. */
export async function loadUserConnection(
  db: AppDatabase,
  viewerId: string,
  other: Other,
): Promise<UserConnectionResponse> {
  const [row, blocks, { context, contactAllowed }] = await Promise.all([
    findConnection(db, viewerId, other.id),
    loadBlockState(db, viewerId, other.id),
    loadTerms(db, viewerId, other),
  ]);
  const pair = pairState(row, viewerId);
  const shared = { noteRequired: !context, ...(context ? { context } : {}) };

  if (pair.state === "none") {
    const requestBlocker: ConnectionRequestBlocker | undefined =
      !canSendWith(blocks) ? "blocked"
      : pair.tooSoon ? "request_too_soon"
      : !contactAllowed ? "contact_not_allowed"
      : undefined;
    return {
      state: "none",
      canRequest: !requestBlocker,
      ...(requestBlocker ? { requestBlocker } : {}),
      ...shared,
    };
  }
  const at = pair.state === "connected" ? (row!.respondedAt ?? row!.requestedAt) : row!.requestedAt;
  return {
    state: pair.state,
    canRequest: false,
    ...shared,
    at: at.toISOString(),
    ...(pair.state === "incoming" && row!.note ? { note: row!.note } : {}),
    ...(pair.state === "incoming" && pair.ignored ? { ignored: true as const } : {}),
  };
}

export async function loadMyConnections(
  db: AppDatabase,
  viewerId: string,
  state: MyConnectionsState,
  page: number,
): Promise<MyConnectionsResponse> {
  const pagination = { page, limit: CONNECTIONS_PAGE_SIZE };
  if (state === "accepted") {
    const { items, hasMore } = await loadCrew(db, viewerId, page);
    return { items, pagination: { ...pagination, hasMore } };
  }
  if (state === "outgoing") {
    const { items, hasMore } = await loadSentRequests(db, viewerId, page);
    return { items, pagination: { ...pagination, hasMore } };
  }
  // Those with something in common come first: the context decides before the page does.
  const waiting = await loadWaitingRequests(db, viewerId);
  const contexts = await loadSharedContexts(
    db,
    viewerId,
    waiting.map((item) => item.member.id),
  );
  const items = waiting
    .map((item) => {
      const context = contexts.get(item.member.id);
      return context ? { ...item, context } : item;
    })
    .sort((a, b) => Number("context" in b) - Number("context" in a));
  const start = (page - 1) * CONNECTIONS_PAGE_SIZE;
  return {
    items: items.slice(start, start + CONNECTIONS_PAGE_SIZE),
    pagination: { ...pagination, hasMore: items.length > start + CONNECTIONS_PAGE_SIZE },
  };
}

/** Sent to the open tabs once the transaction is over. */
type Opened = { conversationId?: string; accepted: boolean; notes: ChatMessage[] };

function tellBoth(userIds: [string, string], { conversationId, accepted, notes }: Opened): void {
  if (conversationId) {
    for (const note of notes) broadcastChatMessage(conversationId, note);
    if (accepted) {
      broadcastChatEvent(conversationId, { type: "conversation.request_accepted", conversationId });
    }
  }
  broadcastInboxChanged(userIds, conversationId);
}

/**
 * Puts the two in each other's crew. A message request between them is accepted
 * too, even an ignored one, and the notes become the first messages.
 */
async function connect(tx: Tx, row: ConnectionRow, crossingNote?: string): Promise<Opened> {
  const now = new Date();
  await tx
    .update(memberConnections)
    .set({
      status: "accepted",
      note: null,
      unansweredCount: 0,
      respondedAt: now,
      requesterSeenAt: null,
      updatedAt: now,
    })
    .where(eq(memberConnections.id, row.id));

  const { requesterId, recipientId } = row;
  const notes = [
    { from: requesterId, body: row.note },
    { from: recipientId, body: crossingNote },
  ].filter((note): note is { from: string; body: string } => Boolean(note.body));

  const existing = await findDirectConversation(tx, requesterId, recipientId);
  if (!existing && notes.length === 0) return { accepted: false, notes: [] };
  const conversation =
    existing ?? (await findOrCreateDirectConversation(tx, requesterId, recipientId)).conversation;

  let accepted = false;
  for (const userId of [requesterId, recipientId]) {
    const opened = await setRequestState(tx, conversation.id, userId, "accepted", [
      "pending",
      "ignored",
    ]);
    accepted ||= opened;
  }

  const sent: ChatMessage[] = [];
  if (notes.length > 0) {
    // The recipient read the note before accepting it, not what else may wait there.
    const caughtUp = !(await hasUnread(tx, conversation.id, recipientId));
    for (const [index, { from, body }] of notes.entries()) {
      sent.push(
        await insertMessage(
          tx,
          conversation.id,
          from,
          { kind: "text", body },
          { createdAt: new Date(now.getTime() + index) },
        ),
      );
    }
    if (caughtUp) {
      await tx
        .update(conversationParticipants)
        .set({ lastReadAt: new Date(now.getTime() + notes.length), updatedAt: now })
        .where(
          and(
            eq(conversationParticipants.conversationId, conversation.id),
            eq(conversationParticipants.userId, recipientId),
          ),
        );
    }
  }
  return { conversationId: conversation.id, accepted, notes: sent };
}

async function hasUnread(tx: Tx, conversationId: string, userId: string): Promise<boolean> {
  const rows = await tx
    .select({ id: messages.id })
    .from(messages)
    .innerJoin(
      conversationParticipants,
      and(
        eq(conversationParticipants.conversationId, messages.conversationId),
        eq(conversationParticipants.userId, userId),
      ),
    )
    .where(
      and(
        eq(messages.conversationId, conversationId),
        ne(messages.userId, userId),
        isNull(messages.deletedAt),
        gt(
          messages.createdAt,
          sql`coalesce(${conversationParticipants.lastReadAt}, 'epoch'::timestamptz)`,
        ),
      ),
    )
    .limit(1);
  return rows.length > 0;
}

/** Throws the reason why the viewer cannot ask. Null: nothing stands in the way. */
function checkCanAsk(
  row: ConnectionRow | null,
  viewerId: string,
  note: string | undefined,
  { context, contactAllowed }: Terms,
): "ask" | "connect" {
  const pair = pairState(row, viewerId);
  if (pair.state === "connected") throw new Refusal(409, "already_connected");
  if (pair.state === "outgoing") throw new Refusal(409, "already_requested");
  // The other person asked first, even if the viewer ignored it: both want it.
  if (pair.state === "incoming") return "connect";
  if (pair.tooSoon) throw new Refusal(409, "request_too_soon");
  if (!contactAllowed) throw new Refusal(403, "contact_not_allowed");
  if (!context && (note?.length ?? 0) < CONNECTION_NOTE_MIN) {
    throw new Refusal(400, "note_required");
  }
  return "ask";
}

/**
 * The viewer asks, or answers a request they had received. Throws a `Refusal`.
 * `isClean` runs between the first checks and the transaction: it can be slow.
 */
export async function requestConnection(
  db: AppDatabase,
  viewerId: string,
  other: Other,
  note: string | undefined,
  isClean: (note: string) => Promise<boolean>,
): Promise<"sent" | "connected"> {
  if (!canSendWith(await loadBlockState(db, viewerId, other.id))) throw new Refusal(403, "blocked");
  const terms = await loadTerms(db, viewerId, other);
  checkCanAsk(await findConnection(db, viewerId, other.id), viewerId, note, terms);
  if (note && !(await isClean(note))) throw new Refusal(422, "content_rejected");

  const opened = await db.transaction(async (tx): Promise<Opened | null> => {
    await lockPair(tx, viewerId, other.id);
    // Again, now that nothing else can happen between the two.
    if (!canSendWith(await loadBlockState(tx, viewerId, other.id))) {
      throw new Refusal(403, "blocked");
    }
    const row = await findConnection(tx, viewerId, other.id);
    if (checkCanAsk(row, viewerId, note, terms) === "connect") return connect(tx, row!, note);

    // One request at a time for the daily limit. Does not wait for foreign keys.
    await tx
      .select({ id: users.id })
      .from(users)
      .where(eq(users.id, viewerId))
      .for("no key update");
    if ((await countRecentConnectionRequests(tx, viewerId)) >= CONNECTION_REQUESTS_PER_DAY) {
      throw new Refusal(429, "rate_limited");
    }
    const now = new Date();
    const again = row?.requesterId === viewerId;
    const values = {
      requesterId: viewerId,
      recipientId: other.id,
      status: "pending" as const,
      note: note ?? null,
      unansweredCount: again ? row.unansweredCount + 1 : 1,
      requestedAt: now,
      respondedAt: null,
      requesterSeenAt: null,
      updatedAt: now,
    };
    await tx
      .insert(memberConnections)
      .values({ pairKey: directKeyFor(viewerId, other.id), ...values })
      .onConflictDoUpdate({ target: memberConnections.pairKey, set: values });
    return null;
  });

  if (opened) tellBoth([viewerId, other.id], opened);
  else broadcastInboxChanged([viewerId, other.id]);
  return opened ? "connected" : "sent";
}

/** The viewer answers the request of `otherId`. Throws a `Refusal`. */
export async function answerConnection(
  db: AppDatabase,
  viewerId: string,
  otherId: string,
  status: "accepted" | "ignored",
): Promise<void> {
  const opened = await db.transaction(async (tx): Promise<Opened | null> => {
    await lockPair(tx, viewerId, otherId);
    const row = await findConnection(tx, viewerId, otherId);
    const pair = pairState(row, viewerId);
    if (pair.state !== "incoming" || (status === "ignored" && pair.ignored)) {
      throw new Refusal(409, "request_not_pending");
    }
    if (status === "accepted") return connect(tx, row!);
    await tx
      .update(memberConnections)
      .set({ status: "ignored", respondedAt: new Date(), updatedAt: new Date() })
      .where(eq(memberConnections.id, row!.id));
    return null;
  });
  // The author of an ignored request is not told.
  if (opened) tellBoth([viewerId, otherId], opened);
  else broadcastInboxChanged([viewerId]);
}

/** Takes the viewer's request back, or ends the connection for both. Throws a `Refusal`. */
export async function endConnection(
  db: AppDatabase,
  viewerId: string,
  otherId: string,
): Promise<void> {
  const cancelled = await db.transaction(async (tx) => {
    await lockPair(tx, viewerId, otherId);
    const row = await findConnection(tx, viewerId, otherId);
    const { state } = pairState(row, viewerId);
    if (state !== "connected" && state !== "outgoing") {
      throw new Refusal(404, "connection_not_found");
    }
    await tx
      .update(memberConnections)
      .set({
        status: state === "connected" ? "removed" : "cancelled",
        note: null,
        respondedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(memberConnections.id, row!.id));
    return state === "outgoing";
  });
  // A request that goes away changes the other person's count. A removal is not told.
  broadcastInboxChanged(cancelled ? [viewerId, otherId] : [viewerId]);
}
