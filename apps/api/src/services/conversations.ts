import {
  and,
  asc,
  count,
  desc,
  eq,
  gt,
  inArray,
  isNull,
  ne,
  sql,
} from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type {
  AttachmentSource,
  ChatMessage,
  ConversationInboxItem,
  ConversationParticipantSummary,
  MessageKind,
} from "@allaboard/types";
import type { AppDatabase } from "../db/client.js";
import {
  conversationParticipants,
  conversations,
  helpRequests,
  messageAnnotationReads,
  messageAnnotations,
  messageReactions,
  messages,
  users,
} from "../db/schema.js";
import { getMediaStorage } from "../lib/media-storage/index.js";
import {
  canSendWith,
  loadBlockStates,
  loadOpenReportMediaKeys,
} from "./chat-safety.js";
import { loadAnnotationCounts } from "./message-annotations.js";
import { enrichChatMessages } from "./message-features.js";
import { displayNameFromUser } from "../lib/user-mappers.js";

export function directKeyFor(userAId: string, userBId: string): string {
  return [userAId, userBId].sort().join(":");
}

export async function rowToChatMessage(
  row: typeof messages.$inferSelect,
  author: Pick<typeof users.$inferSelect, "id" | "fullName" | "email" | "avatarUrl">,
): Promise<ChatMessage> {
  const kind = row.messageKind as MessageKind;
  const message: ChatMessage = {
    id: row.id,
    kind,
    userId: row.userId,
    userName: displayNameFromUser(author),
    avatarUrl: author.avatarUrl ?? undefined,
    createdAt: row.createdAt.toISOString(),
    type: "message",
  };

  if (row.deletedAt) {
    message.deletedAt = row.deletedAt.toISOString();
    return message;
  }

  if (row.body?.trim()) {
    message.body = row.body.trim();
  }
  if (row.editedAt) {
    message.editedAt = row.editedAt.toISOString();
  }

  if (
    row.attachmentKey &&
    row.attachmentMime &&
    row.attachmentSizeBytes != null
  ) {
    message.attachment = {
      url: await getMediaStorage().resolveUrl(row.attachmentKey),
      mimeType: row.attachmentMime,
      sizeBytes: row.attachmentSizeBytes,
      ...(row.attachmentDurationMs != null ?
        { durationMs: row.attachmentDurationMs }
      : {}),
      ...(row.attachmentSource ?
        { source: row.attachmentSource as AttachmentSource }
      : {}),
      ...(row.attachmentName ? { name: row.attachmentName } : {}),
    };
  }

  return message;
}

function rowToParticipantSummary(
  row: typeof users.$inferSelect,
): ConversationParticipantSummary {
  return {
    id: row.id,
    displayName: displayNameFromUser(row),
    avatarUrl: row.avatarUrl ?? undefined,
  };
}

export async function findOrCreateDirectConversation(
  db: AppDatabase,
  senderId: string,
  recipientId: string,
  topic?: string | null,
): Promise<{ conversation: typeof conversations.$inferSelect; created: boolean }> {
  const key = directKeyFor(senderId, recipientId);
  const existing = await db
    .select()
    .from(conversations)
    .where(eq(conversations.directKey, key))
    .limit(1);

  if (existing[0]) {
    await ensureParticipants(db, existing[0].id, senderId, recipientId);
    if (topic?.trim() && !existing[0].topic) {
      await db
        .update(conversations)
        .set({ topic: topic.trim(), updatedAt: new Date() })
        .where(eq(conversations.id, existing[0].id));
      const refreshed = await db
        .select()
        .from(conversations)
        .where(eq(conversations.id, existing[0].id))
        .limit(1);
      return { conversation: refreshed[0] ?? existing[0], created: false };
    }
    return { conversation: existing[0], created: false };
  }

  const inserted = await db
    .insert(conversations)
    .values({
      directKey: key,
      topic: topic?.trim() || null,
    })
    .returning();
  const conversation = inserted[0];
  if (!conversation) {
    throw new Error("conversation_insert_failed");
  }
  await ensureParticipants(db, conversation.id, senderId, recipientId);
  return { conversation, created: true };
}

async function ensureParticipants(
  db: AppDatabase,
  conversationId: string,
  userAId: string,
  userBId: string,
): Promise<void> {
  for (const userId of [userAId, userBId]) {
    const rows = await db
      .select({ id: conversationParticipants.id })
      .from(conversationParticipants)
      .where(
        and(
          eq(conversationParticipants.conversationId, conversationId),
          eq(conversationParticipants.userId, userId),
        ),
      )
      .limit(1);
    if (rows.length === 0) {
      await db.insert(conversationParticipants).values({
        conversationId,
        userId,
      });
    }
  }
}

export async function loadParticipantForUser(
  db: AppDatabase,
  conversationId: string,
  userId: string,
) {
  const rows = await db
    .select()
    .from(conversationParticipants)
    .where(
      and(
        eq(conversationParticipants.conversationId, conversationId),
        eq(conversationParticipants.userId, userId),
      ),
    )
    .limit(1);
  return rows[0] ?? null;
}

export async function isConversationParticipant(
  db: AppDatabase,
  conversationId: string,
  userId: string,
): Promise<boolean> {
  const row = await loadParticipantForUser(db, conversationId, userId);
  return row !== null;
}

export async function markConversationReadForUser(
  db: AppDatabase,
  conversationId: string,
  userId: string,
): Promise<void> {
  await db
    .update(conversationParticipants)
    .set({ lastReadAt: new Date(), updatedAt: new Date() })
    .where(
      and(
        eq(conversationParticipants.conversationId, conversationId),
        eq(conversationParticipants.userId, userId),
      ),
    );
}

/**
 * Messages the viewer has not read yet: written by someone else, not deleted,
 * and newer than the viewer's `last_read_at` (all of them when never read).
 */
function unreadMessagesCondition(viewerId: string) {
  return and(
    ne(messages.userId, viewerId),
    isNull(messages.deletedAt),
    gt(
      messages.createdAt,
      sql`coalesce(${conversationParticipants.lastReadAt}, 'epoch'::timestamptz)`,
    ),
  );
}

/** Unread count per conversation the viewer takes part in, in one query. */
export async function countUnreadMessagesByConversation(
  db: AppDatabase,
  viewerId: string,
  conversationIds: string[],
): Promise<Map<string, number>> {
  if (conversationIds.length === 0) return new Map();
  const rows = await db
    .select({ conversationId: messages.conversationId, total: count() })
    .from(messages)
    .innerJoin(
      conversationParticipants,
      and(
        eq(conversationParticipants.conversationId, messages.conversationId),
        eq(conversationParticipants.userId, viewerId),
      ),
    )
    .where(
      and(
        inArray(messages.conversationId, conversationIds),
        unreadMessagesCondition(viewerId),
      ),
    )
    .groupBy(messages.conversationId);
  return new Map(rows.map((r) => [r.conversationId, Number(r.total)]));
}

/** Unread messages across every conversation of the viewer (sidebar badge). */
export async function countUnreadMessagesForUser(
  db: AppDatabase,
  viewerId: string,
): Promise<number> {
  const rows = await db
    .select({ total: count() })
    .from(messages)
    .innerJoin(
      conversationParticipants,
      and(
        eq(conversationParticipants.conversationId, messages.conversationId),
        eq(conversationParticipants.userId, viewerId),
      ),
    )
    .where(unreadMessagesCondition(viewerId));
  return Number(rows[0]?.total ?? 0);
}

export async function loadOtherParticipant(
  db: AppDatabase,
  conversationId: string,
  viewerId: string,
): Promise<typeof users.$inferSelect | null> {
  const rows = await db
    .select({ user: users })
    .from(conversationParticipants)
    .innerJoin(users, eq(conversationParticipants.userId, users.id))
    .where(
      and(
        eq(conversationParticipants.conversationId, conversationId),
        ne(conversationParticipants.userId, viewerId),
      ),
    )
    .limit(1);
  return rows[0]?.user ?? null;
}

/** Latest message of each conversation (deleted ones included), in one query. */
async function loadLastMessages(
  db: AppDatabase,
  conversationIds: string[],
): Promise<Map<string, ChatMessage>> {
  if (conversationIds.length === 0) return new Map();
  const rows = await db
    .selectDistinctOn([messages.conversationId], { message: messages, user: users })
    .from(messages)
    .innerJoin(users, eq(messages.userId, users.id))
    .where(inArray(messages.conversationId, conversationIds))
    .orderBy(messages.conversationId, desc(messages.createdAt));
  const mapped = await Promise.all(
    rows.map(
      async (row) =>
        [row.message.conversationId, await rowToChatMessage(row.message, row.user)] as const,
    ),
  );
  return new Map(mapped);
}

/**
 * The viewer's inbox in a fixed number of queries, whatever the number of
 * conversations: memberships with the other participant, then last messages,
 * unread counts and block states batched over every conversation.
 */
export async function loadInboxForUser(
  db: AppDatabase,
  viewerId: string,
): Promise<ConversationInboxItem[]> {
  const otherParticipant = alias(conversationParticipants, "other_participant");
  const membership = await db
    .select({ conversation: conversations, other: users })
    .from(conversationParticipants)
    .innerJoin(
      conversations,
      eq(conversationParticipants.conversationId, conversations.id),
    )
    .innerJoin(
      otherParticipant,
      and(
        eq(otherParticipant.conversationId, conversations.id),
        ne(otherParticipant.userId, viewerId),
      ),
    )
    .innerJoin(users, eq(otherParticipant.userId, users.id))
    .where(eq(conversationParticipants.userId, viewerId))
    .orderBy(desc(conversations.updatedAt), asc(conversations.id));

  // A direct conversation has a single other participant: keep the first row.
  const seen = new Set<string>();
  const rows = membership.filter((row) => {
    if (seen.has(row.conversation.id)) return false;
    seen.add(row.conversation.id);
    return true;
  });
  if (rows.length === 0) return [];

  const conversationIds = rows.map((row) => row.conversation.id);
  const [lastMessages, unreadCounts, blockStates] = await Promise.all([
    loadLastMessages(db, conversationIds),
    countUnreadMessagesByConversation(db, viewerId, conversationIds),
    loadBlockStates(
      db,
      viewerId,
      rows.map((row) => row.other.id),
    ),
  ]);

  return rows.map((row) => {
    const blocks = blockStates.get(row.other.id) ?? {
      blockedByMe: false,
      blockedByOther: false,
    };
    return {
      id: row.conversation.id,
      topic: row.conversation.topic ?? undefined,
      updatedAt: row.conversation.updatedAt.toISOString(),
      otherParticipant: rowToParticipantSummary(row.other),
      lastMessage: lastMessages.get(row.conversation.id),
      unreadCount: unreadCounts.get(row.conversation.id) ?? 0,
      blockedByMe: blocks.blockedByMe,
      canSend: canSendWith(blocks),
    };
  });
}

export async function countMessagesInConversation(
  db: AppDatabase,
  conversationId: string,
): Promise<number> {
  const rows = await db
    .select({ total: count() })
    .from(messages)
    .where(eq(messages.conversationId, conversationId));
  return Number(rows[0]?.total ?? 0);
}

type MessageWithAuthor = {
  message: typeof messages.$inferSelect;
  user: typeof users.$inferSelect;
};

/** Rows (any order) to chronological ChatMessages with reactions, quotes, counts. */
async function rowsToChatMessages(
  db: AppDatabase,
  rows: MessageWithAuthor[],
  viewerId?: string,
): Promise<ChatMessage[]> {
  const sorted = [...rows].sort(
    (a, b) =>
      a.message.createdAt.getTime() - b.message.createdAt.getTime() ||
      a.message.id.localeCompare(b.message.id),
  );
  const items = await Promise.all(
    sorted.map((r) => rowToChatMessage(r.message, r.user)),
  );
  // #241 lot 2: quoted message excerpts and reactions.
  await enrichChatMessages(
    db,
    items,
    sorted.map((r) => r.message),
    viewerId,
  );

  // #197: annotation counts on video messages, for the viewer.
  if (viewerId) {
    const videoIds = items
      .filter((m) => m.kind === "video" && !m.deletedAt)
      .map((m) => m.id);
    const counts = await loadAnnotationCounts(db, videoIds, viewerId);
    for (const item of items) {
      const c = counts.get(item.id);
      if (c) {
        item.annotationCount = c.total;
        item.unreadAnnotationCount = c.unread;
      }
    }
  }
  return items;
}

/**
 * Thread order is (created_at, id). Compared in SQL against the anchor row:
 * a JS Date keeps milliseconds only, Postgres keeps microseconds, so messages
 * sent within the same millisecond would land on the wrong side.
 */
function olderThan(anchorId: string) {
  return sql`(${messages.createdAt}, ${messages.id}) < (SELECT a.created_at, a.id FROM messages a WHERE a.id = ${anchorId})`;
}

function newerThan(anchorId: string) {
  return sql`(${messages.createdAt}, ${messages.id}) > (SELECT a.created_at, a.id FROM messages a WHERE a.id = ${anchorId})`;
}

async function hasMessagesOlderThan(
  db: AppDatabase,
  conversationId: string,
  oldest: ChatMessage | undefined,
): Promise<boolean> {
  if (!oldest) return false;
  const rows = await db
    .select({ id: messages.id })
    .from(messages)
    .where(
      and(
        eq(messages.conversationId, conversationId),
        olderThan(oldest.id),
      ),
    )
    .limit(1);
  return rows.length > 0;
}

export type MessagesWindow = {
  items: ChatMessage[];
  total: number;
  /** Older messages exist before the first item ("load older"). */
  hasOlder: boolean;
  /** Newer messages exist after the last item (only `around`). */
  hasNewer: boolean;
};

export async function loadMessagesPage(
  db: AppDatabase,
  conversationId: string,
  offset: number,
  limit: number,
  viewerId?: string,
): Promise<MessagesWindow> {
  const total = await countMessagesInConversation(db, conversationId);
  const rows = await db
    .select({ message: messages, user: users })
    .from(messages)
    .innerJoin(users, eq(messages.userId, users.id))
    .where(eq(messages.conversationId, conversationId))
    .orderBy(desc(messages.createdAt), desc(messages.id))
    .limit(limit)
    .offset(offset);
  const items = await rowsToChatMessages(db, rows, viewerId);
  return {
    items,
    total,
    hasOlder: offset + rows.length < total,
    hasNewer: offset > 0,
  };
}

async function findMessageRow(
  db: AppDatabase,
  conversationId: string,
  messageId: string,
) {
  const rows = await db
    .select({ createdAt: messages.createdAt, id: messages.id })
    .from(messages)
    .where(and(eq(messages.id, messageId), eq(messages.conversationId, conversationId)))
    .limit(1);
  return rows[0] ?? null;
}

/**
 * #241 lot 3: `limit` messages just before `messageId` ("load older"), in
 * chronological order. Null when the message is not in the conversation.
 */
export async function loadMessagesBefore(
  db: AppDatabase,
  conversationId: string,
  messageId: string,
  limit: number,
  viewerId?: string,
): Promise<MessagesWindow | null> {
  const anchor = await findMessageRow(db, conversationId, messageId);
  if (!anchor) return null;
  const total = await countMessagesInConversation(db, conversationId);
  const rows = await db
    .select({ message: messages, user: users })
    .from(messages)
    .innerJoin(users, eq(messages.userId, users.id))
    .where(and(eq(messages.conversationId, conversationId), olderThan(anchor.id)))
    .orderBy(desc(messages.createdAt), desc(messages.id))
    .limit(limit + 1);
  const hasOlder = rows.length > limit;
  const items = await rowsToChatMessages(db, rows.slice(0, limit), viewerId);
  return { items, total, hasOlder, hasNewer: true };
}

/** Newer messages shown with a search hit before the window stops (#241 lot 3). */
export const MESSAGES_AROUND_NEWER_MAX = 990;
/** Older messages shown before the target. */
export const MESSAGES_AROUND_CONTEXT = 10;

/**
 * Opens the thread on `messageId` (search hit): 10 older messages, the
 * target, and the newer ones up to 990. When more are newer, the window
 * stops there and `hasNewer` is true. Null when the message is not in the
 * conversation.
 */
export async function loadMessagesAround(
  db: AppDatabase,
  conversationId: string,
  messageId: string,
  viewerId: string,
  newerMax = MESSAGES_AROUND_NEWER_MAX,
): Promise<MessagesWindow | null> {
  const anchor = await findMessageRow(db, conversationId, messageId);
  if (!anchor) return null;
  const total = await countMessagesInConversation(db, conversationId);
  const base = () =>
    db
      .select({ message: messages, user: users })
      .from(messages)
      .innerJoin(users, eq(messages.userId, users.id));
  const [older, target, newer] = await Promise.all([
    base()
      .where(and(eq(messages.conversationId, conversationId), olderThan(anchor.id)))
      .orderBy(desc(messages.createdAt), desc(messages.id))
      .limit(MESSAGES_AROUND_CONTEXT),
    base().where(eq(messages.id, anchor.id)).limit(1),
    base()
      .where(and(eq(messages.conversationId, conversationId), newerThan(anchor.id)))
      .orderBy(asc(messages.createdAt), asc(messages.id))
      .limit(newerMax + 1),
  ]);
  const hasNewer = newer.length > newerMax;
  const items = await rowsToChatMessages(
    db,
    [...older, ...target, ...newer.slice(0, newerMax)],
    viewerId,
  );
  return {
    items,
    total,
    hasOlder: await hasMessagesOlderThan(db, conversationId, items[0]),
    hasNewer,
  };
}

export type InsertMessageInput =
  | { kind: "text"; body: string; replyToMessageId?: string }
  | {
      kind: "audio" | "video" | "image" | "file";
      body?: string;
      replyToMessageId?: string;
      attachment: {
        key: string;
        mimeType: string;
        sizeBytes: number;
        durationMs?: number;
        source: AttachmentSource;
        /** Images and PDF (#241 lot 3). */
        name?: string;
      };
    };

export type InsertMessageOptions = {
  messageId?: string;
};

export async function insertMessage(
  db: AppDatabase,
  conversationId: string,
  senderId: string,
  input: InsertMessageInput,
  options?: InsertMessageOptions,
): Promise<ChatMessage> {
  let values: typeof messages.$inferInsert;

  if (input.kind === "text") {
    const body = input.body.trim();
    if (!body) {
      throw new Error("message_body_required");
    }
    values = {
      ...(options?.messageId ? { id: options.messageId } : {}),
      conversationId,
      userId: senderId,
      messageKind: "text",
      body,
      replyToMessageId: input.replyToMessageId ?? null,
    };
  } else {
    const { attachment, body } = input;
    values = {
      ...(options?.messageId ? { id: options.messageId } : {}),
      conversationId,
      userId: senderId,
      messageKind: input.kind,
      body: body?.trim() || null,
      attachmentKey: attachment.key,
      attachmentMime: attachment.mimeType,
      attachmentSizeBytes: attachment.sizeBytes,
      attachmentDurationMs: attachment.durationMs ?? null,
      attachmentSource: attachment.source,
      attachmentName: attachment.name ?? null,
      replyToMessageId: input.replyToMessageId ?? null,
    };
  }

  const inserted = await db.insert(messages).values(values).returning();
  const message = inserted[0];
  if (!message) {
    throw new Error("message_insert_failed");
  }

  await db
    .update(conversations)
    .set({ updatedAt: new Date() })
    .where(eq(conversations.id, conversationId));

  const authorRows = await db
    .select()
    .from(users)
    .where(eq(users.id, senderId))
    .limit(1);
  const author = authorRows[0];
  if (!author) {
    throw new Error("message_author_not_found");
  }
  const chatMessage = await rowToChatMessage(message, author);
  await enrichChatMessages(db, [chatMessage], [message], senderId);
  if (chatMessage.kind === "video") {
    chatMessage.annotationCount = 0;
    chatMessage.unreadAnnotationCount = 0;
  }
  return chatMessage;
}

export async function resolveHelpRequestTopic(
  db: AppDatabase,
  helpRequestId: string,
): Promise<string | null> {
  const rows = await db
    .select({ title: helpRequests.title })
    .from(helpRequests)
    .where(eq(helpRequests.id, helpRequestId))
    .limit(1);
  return rows[0]?.title?.trim() || null;
}

export type MessageRow = typeof messages.$inferSelect;

export type DeleteMessageResult = {
  message: ChatMessage;
  /** Media object to remove from storage once the row is cleared. */
  attachmentKey: string | null;
};

/**
 * #241: clears a message in place. Text and attachment columns are emptied,
 * its annotations (with their replies) and annotation read markers deleted.
 * The caller removes the media object afterwards (see `removeMessageMedia`).
 */
export async function deleteMessage(
  db: AppDatabase,
  row: MessageRow,
): Promise<DeleteMessageResult> {
  const now = new Date();
  const updated = await db.transaction(async (tx) => {
    // Replies go with their annotation (FK cascade).
    await tx
      .delete(messageAnnotations)
      .where(eq(messageAnnotations.messageId, row.id));
    await tx
      .delete(messageReactions)
      .where(eq(messageReactions.messageId, row.id));
    await tx
      .delete(messageAnnotationReads)
      .where(eq(messageAnnotationReads.messageId, row.id));
    const rows = await tx
      .update(messages)
      .set({
        deletedAt: now,
        body: null,
        attachmentKey: null,
        attachmentMime: null,
        attachmentSizeBytes: null,
        attachmentDurationMs: null,
        attachmentSource: null,
        attachmentName: null,
        updatedAt: now,
      })
      .where(and(eq(messages.id, row.id), isNull(messages.deletedAt)))
      .returning();
    return rows[0] ?? null;
  });
  if (!updated) {
    throw new Error("message_already_deleted");
  }

  const authorRows = await db
    .select()
    .from(users)
    .where(eq(users.id, updated.userId))
    .limit(1);
  const author = authorRows[0];
  if (!author) {
    throw new Error("message_author_not_found");
  }
  return {
    message: await rowToChatMessage(updated, author),
    attachmentKey: row.attachmentKey,
  };
}

/**
 * Removes a deleted message's media object. A failure is only logged: the
 * message is already cleared, and the media cleanup job (`media:gc`) removes
 * any object no message references. An object an open report still needs as
 * evidence is kept (#241); the cleanup job removes it once the report closes.
 */
export async function removeMessageMedia(
  db: AppDatabase,
  attachmentKey: string | null,
  log: { warn: (obj: object, msg: string) => void },
): Promise<void> {
  if (!attachmentKey) return;
  const evidence = await loadOpenReportMediaKeys(db, [attachmentKey]);
  if (evidence.has(attachmentKey)) return;
  try {
    await getMediaStorage().delete(attachmentKey);
  } catch (error) {
    log.warn(
      { attachmentKey, err: error instanceof Error ? error.message : String(error) },
      "message media delete failed; media:gc will remove it",
    );
  }
}
