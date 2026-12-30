import { and, eq, inArray, isNull, ne, sql, type SQL } from "drizzle-orm";
import type { ConversationRequestState, SharedContext } from "@allaboard/types";

import type { AppDatabase } from "../db/client.js";
import { conversationParticipants, messages, users } from "../db/schema.js";
import { PROJECT_INVITATION_DAYS } from "../lib/project-team.js";

/**
 * Message requests: a first message from someone the recipient has not dealt
 * with waits in their "Requests" tab, unless their setting refuses it.
 * Spec: Docs/product/connections.md (slices 1 and 2).
 */

type Executor = Pick<AppDatabase, "execute">;
type Reader = Pick<AppDatabase, "select" | "selectDistinct">;
type Writer = Pick<AppDatabase, "select" | "update">;

/** Text of a message request. An ordinary message can be longer. */
export const MESSAGE_REQUEST_MAX_LENGTH = 500;
/** Conversations a member can start as a request in a rolling 24 hours. */
export const MESSAGE_REQUESTS_PER_DAY = 10;

/** Projects `member` owns or is on the team of, as a subquery with one column `id`. */
function teamsOf(member: SQL): SQL {
  return sql`(
    SELECT p.id FROM projects p WHERE p.owner_id = ${member}
    UNION ALL
    SELECT c.project_id FROM project_contributors c
    WHERE c.user_id = ${member} AND c.status = 'accepted'
  )`;
}

/**
 * True when `recipient` chose to deal with `sender`, who can then write to them
 * directly. Only what the recipient did counts, never what the sender did:
 * answering someone's question must not open their inbox. Column arguments must
 * not use the one-letter aliases below.
 */
function actedFirst(recipient: SQL, sender: SQL): SQL {
  return sql`(
    -- They are in each other's crew.
    EXISTS (
      SELECT 1 FROM member_connections k
      WHERE k.status = 'accepted' AND (
        (k.requester_id = ${sender} AND k.recipient_id = ${recipient})
        OR (k.requester_id = ${recipient} AND k.recipient_id = ${sender})
      )
    )
    -- An admin, or a mentor while the recipient asks for a mentor.
    OR EXISTS (
      SELECT 1 FROM users u
      WHERE u.id = ${sender} AND (
        u.role = 'admin'
        OR (u.role = 'mentor' AND EXISTS (
          SELECT 1 FROM help_requests h
          WHERE h.author_id = ${recipient}::text
            AND h.mentor_help_requested AND h.status = 'open'
            AND h.deleted_at IS NULL AND NOT h.flagged_for_moderation
        ))
      )
    )
    -- The recipient answered the sender's help request.
    OR EXISTS (
      SELECT 1 FROM responses r JOIN help_requests h ON h.id = r.help_request_id
      WHERE r.author_id = ${recipient}::text AND h.author_id = ${sender}::text
        AND NOT r.flagged_for_moderation
        AND h.deleted_at IS NULL AND NOT h.flagged_for_moderation
    )
    -- The recipient gave the sender a +1.
    OR EXISTS (
      SELECT 1 FROM certifications c
      WHERE c.recipient_id = ${sender} AND c.attester_id = ${recipient}
        AND c.revoked_at IS NULL
    )
    -- The recipient applied to the sender's mission, or accepted them on theirs.
    OR EXISTS (
      SELECT 1 FROM mission_applications a JOIN missions m ON m.id = a.mission_id
      WHERE (m.author_id = ${sender} AND a.applicant_id = ${recipient} AND a.status <> 'withdrawn')
         OR (m.author_id = ${recipient} AND a.applicant_id = ${sender} AND a.status = 'accepted')
    )
    -- Both are on the team of a project.
    OR EXISTS (
      SELECT 1 FROM ${teamsOf(recipient)} theirs JOIN ${teamsOf(sender)} mine ON mine.id = theirs.id
    )
    -- The recipient applied to a spot on the sender's project.
    OR EXISTS (
      SELECT 1 FROM project_applications a
      JOIN project_spots s ON s.id = a.spot_id
      JOIN projects p ON p.id = s.project_id
      WHERE p.owner_id = ${sender} AND a.applicant_id = ${recipient} AND a.status <> 'withdrawn'
    )
    -- The recipient invited the sender to a project.
    OR EXISTS (
      SELECT 1 FROM project_contributors c JOIN projects p ON p.id = c.project_id
      WHERE p.owner_id = ${recipient} AND c.user_id = ${sender} AND c.status = 'pending'
        AND c.invited_at > now() - make_interval(days => ${PROJECT_INVITATION_DAYS})
    )
  )`;
}

export async function recipientActedFirst(
  db: Executor,
  { recipientId, senderId }: { recipientId: string; senderId: string },
): Promise<boolean> {
  const result = await db.execute<{ acted: boolean }>(
    sql`SELECT ${actedFirst(sql`${recipientId}::uuid`, sql`${senderId}::uuid`)} AS acted`,
  );
  return result.rows[0]?.acted === true;
}

export type OpenedRequest = { conversationId: string; recipientId: string; senderId: string };

/**
 * Opens the waiting requests, sent or received by the viewer, whose recipient
 * has dealt with the sender since. An ignored one stays ignored: the recipient
 * decided about that conversation.
 */
export async function openActedRequests(
  db: Executor,
  viewerId: string,
): Promise<OpenedRequest[]> {
  const result = await db.execute<{
    conversation_id: string;
    recipient_id: string;
    sender_id: string;
  }>(sql`
    UPDATE conversation_participants received
    SET request_state = 'accepted', updated_at = now()
    FROM conversation_participants sent
    WHERE received.request_state = 'pending' AND received.requested_at IS NOT NULL
      AND sent.conversation_id = received.conversation_id AND sent.user_id <> received.user_id
      AND (received.user_id = ${viewerId} OR sent.user_id = ${viewerId})
      AND ${actedFirst(sql`received.user_id`, sql`sent.user_id`)}
    RETURNING received.conversation_id, received.user_id AS recipient_id, sent.user_id AS sender_id
  `);
  return result.rows.map((row) => ({
    conversationId: row.conversation_id,
    recipientId: row.recipient_id,
    senderId: row.sender_id,
  }));
}

/** The state of each participant, by user id. */
export async function loadRequestStates(
  db: Reader,
  conversationId: string,
): Promise<Map<string, ConversationRequestState>> {
  const rows = await db
    .select({
      userId: conversationParticipants.userId,
      state: conversationParticipants.requestState,
    })
    .from(conversationParticipants)
    .where(eq(conversationParticipants.conversationId, conversationId));
  return new Map(rows.map((row) => [row.userId, row.state]));
}

/** False while a request waits or is ignored: no "Seen", no "typing", no reaction. */
export async function isOpenForBoth(db: Reader, conversationId: string): Promise<boolean> {
  const states = await loadRequestStates(db, conversationId);
  return [...states.values()].every((state) => state === "accepted");
}

/** Moves a participant from one of the `from` states. False when they were in none of them. */
export async function setRequestState(
  db: Writer,
  conversationId: string,
  userId: string,
  to: ConversationRequestState,
  from: ConversationRequestState[],
): Promise<boolean> {
  const rows = await db
    .update(conversationParticipants)
    .set({ requestState: to, updatedAt: new Date() })
    .where(
      and(
        eq(conversationParticipants.conversationId, conversationId),
        eq(conversationParticipants.userId, userId),
        inArray(conversationParticipants.requestState, from),
      ),
    )
    .returning({ id: conversationParticipants.id });
  return rows.length > 0;
}

/** Who has a message left in each conversation: `<conversation id>:<user id>`. */
export async function loadLiveAuthors(
  db: Reader,
  conversationIds: string[],
): Promise<Set<string>> {
  if (conversationIds.length === 0) return new Set();
  const rows = await db
    .selectDistinct({ conversationId: messages.conversationId, userId: messages.userId })
    .from(messages)
    .where(and(inArray(messages.conversationId, conversationIds), isNull(messages.deletedAt)));
  return new Set(rows.map((row) => `${row.conversationId}:${row.userId}`));
}

export type RequestClaim =
  | "ordinary"
  | "request"
  | "request_pending"
  | "contact_not_allowed"
  | "rate_limited";

/**
 * Decides, in the transaction that inserts the message, whether the sender may
 * send it as a request. The sender's row is locked, so two messages sent at once
 * cannot both pass.
 */
export async function claimMessageRequest(
  tx: Writer,
  {
    conversationId,
    senderId,
    recipientId,
    contactAllowed,
  }: {
    conversationId: string;
    senderId: string;
    recipientId: string;
    /** From {@link canContactFirst}. */
    contactAllowed: boolean;
  },
): Promise<RequestClaim> {
  await tx.select({ id: users.id }).from(users).where(eq(users.id, senderId)).for("update");

  const recipientRow = and(
    eq(conversationParticipants.conversationId, conversationId),
    eq(conversationParticipants.userId, recipientId),
  );
  const [recipient] = await tx
    .select({ state: conversationParticipants.requestState })
    .from(conversationParticipants)
    .where(recipientRow)
    .limit(1);
  // Accepted while this message was on its way.
  if (!recipient || recipient.state === "accepted") return "ordinary";

  const live = await tx
    .select({ id: messages.id })
    .from(messages)
    .where(
      and(
        eq(messages.conversationId, conversationId),
        eq(messages.userId, senderId),
        isNull(messages.deletedAt),
      ),
    )
    .limit(1);
  if (live.length > 0) return "request_pending";
  if (!contactAllowed) return "contact_not_allowed";

  // This conversation is left out: deleting a request and writing it again is one request.
  const [recent] = await tx
    .select({ total: sql<number>`count(*)::int` })
    .from(conversationParticipants)
    .where(
      and(
        ne(conversationParticipants.conversationId, conversationId),
        ne(conversationParticipants.userId, senderId),
        sql`${conversationParticipants.requestedAt} > now() - interval '24 hours'`,
        sql`${conversationParticipants.conversationId} IN (
          SELECT mine.conversation_id FROM conversation_participants mine WHERE mine.user_id = ${senderId}
        )`,
      ),
    );
  if ((recent?.total ?? 0) >= MESSAGE_REQUESTS_PER_DAY) return "rate_limited";

  await tx
    .update(conversationParticipants)
    .set({ requestedAt: new Date(), updatedAt: new Date() })
    .where(recipientRow);
  return "request";
}

/** Requests waiting for the viewer, with a message left in them. */
export async function countMessageRequests(db: Reader, viewerId: string): Promise<number> {
  const [row] = await db
    .select({ total: sql<number>`count(*)::int` })
    .from(conversationParticipants)
    .where(
      and(
        eq(conversationParticipants.userId, viewerId),
        eq(conversationParticipants.requestState, "pending"),
        sql`EXISTS (
          SELECT 1 FROM messages m
          WHERE m.conversation_id = ${conversationParticipants.conversationId}
            AND m.user_id <> ${viewerId} AND m.deleted_at IS NULL
        )`,
      ),
    );
  return row?.total ?? 0;
}

type ContextRow = { other_id: string; id: string; title: string };

/**
 * What the viewer shares with each of the others: a project team first, then a
 * mission, then a help request, the most recent of its kind. Nothing is stored,
 * so a deleted project or a hidden mission disappears. For the two of them only.
 */
export async function loadSharedContexts(
  db: Executor,
  viewerId: string,
  otherIds: string[],
): Promise<Map<string, SharedContext>> {
  const contexts = new Map<string, SharedContext>();
  const ids = [...new Set(otherIds)];
  if (ids.length === 0) return contexts;

  const team = sql`(
    SELECT p.id AS project_id, p.owner_id AS member_id, p.created_at AS joined_at FROM projects p
    UNION ALL
    SELECT c.project_id, c.user_id, coalesce(c.status_changed_at, c.invited_at)
    FROM project_contributors c WHERE c.status = 'accepted'
  )`;
  const crew = sql`(
    SELECT m.id AS mission_id, m.author_id AS member_id, m.created_at AS joined_at FROM missions m
    UNION ALL
    SELECT a.mission_id, a.applicant_id, coalesce(a.decided_at, a.created_at)
    FROM mission_applications a WHERE a.status = 'accepted'
  )`;

  const [projects, missions, helps] = await Promise.all([
    db.execute<ContextRow>(sql`
      SELECT DISTINCT ON (o.member_id) o.member_id AS other_id, p.id, p.title
      FROM ${team} o JOIN ${team} v ON v.project_id = o.project_id
      JOIN projects p ON p.id = o.project_id
      WHERE v.member_id = ${viewerId} AND o.member_id IN ${ids}
      ORDER BY o.member_id, greatest(o.joined_at, v.joined_at) DESC
    `),
    db.execute<ContextRow>(sql`
      SELECT DISTINCT ON (o.member_id) o.member_id AS other_id, m.id, m.title
      FROM ${crew} o JOIN ${crew} v ON v.mission_id = o.mission_id
      JOIN missions m ON m.id = o.mission_id
      WHERE v.member_id = ${viewerId} AND o.member_id IN ${ids} AND m.hidden_at IS NULL
      ORDER BY o.member_id, greatest(o.joined_at, v.joined_at) DESC
    `),
    db.execute<ContextRow & { answered_by: "me" | "them" }>(sql`
      SELECT DISTINCT ON (help.other_id) help.other_id, h.id, h.title, help.answered_by
      FROM (
        SELECT h.author_id AS other_id, h.id AS request_id, r.created_at, 'me' AS answered_by
        FROM responses r JOIN help_requests h ON h.id = r.help_request_id
        WHERE r.author_id = ${viewerId} AND h.author_id IN ${ids} AND NOT r.flagged_for_moderation
        UNION ALL
        SELECT r.author_id, h.id, r.created_at, 'them'
        FROM responses r JOIN help_requests h ON h.id = r.help_request_id
        WHERE h.author_id = ${viewerId} AND r.author_id IN ${ids} AND NOT r.flagged_for_moderation
      ) help
      JOIN help_requests h ON h.id = help.request_id
      WHERE h.deleted_at IS NULL AND NOT h.flagged_for_moderation
      ORDER BY help.other_id, help.created_at DESC
    `),
  ]);

  // Weakest first: a stronger one replaces it.
  for (const { other_id, id, title, answered_by } of helps.rows) {
    contexts.set(other_id, { kind: "help", id, title, answeredBy: answered_by });
  }
  for (const { other_id, id, title } of missions.rows) {
    contexts.set(other_id, { kind: "mission", id, title });
  }
  for (const { other_id, id, title } of projects.rows) {
    contexts.set(other_id, { kind: "project", id, title });
  }
  return contexts;
}

/**
 * Whether the recipient's setting lets the sender write to them first. The
 * people the recipient has dealt with always can.
 */
export async function canContactFirst(
  db: Executor,
  recipient: Pick<typeof users.$inferSelect, "id" | "contactPolicy">,
  senderId: string,
): Promise<boolean> {
  if (recipient.contactPolicy === "everyone") return true;
  if (await recipientActedFirst(db, { recipientId: recipient.id, senderId })) return true;
  if (recipient.contactPolicy === "nobody") return false;
  return (await loadSharedContexts(db, recipient.id, [senderId])).has(senderId);
}
