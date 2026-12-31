/**
 * Connections between members (Docs/product/connections.md, slice 3): the state
 * of a pair, the lists and the counts. Expiry is computed on read: no job.
 */
import { and, count, desc, eq, inArray, isNotNull, isNull, lte, ne, sql } from "drizzle-orm";
import type {
  ConnectionMember,
  IncomingConnectionRequest,
  MemberConnection,
  OutgoingConnectionRequest,
} from "@allaboard/types";

import type { AppDatabase } from "../db/client.js";
import { memberConnections, users } from "../db/schema.js";
import { directKeyFor } from "./direct-key.js";
import { displayNameFromUser } from "./user-mappers.js";

/** Days a request waits, and days before the same person can ask again. */
export const CONNECTION_REQUEST_DAYS = 30;
/** Requests one member can send in a rolling 24 hours. */
export const CONNECTION_REQUESTS_PER_DAY = 20;
/** After as many requests in a row without an acceptance, that person cannot ask again. */
export const CONNECTION_REQUESTS_IN_A_ROW = 2;
export const CONNECTION_NOTE_MAX = 200;
/** Without anything in common, the note says who asks. */
export const CONNECTION_NOTE_MIN = 20;
export const CONNECTIONS_PAGE_SIZE = 24;

const DAY_MS = 24 * 60 * 60 * 1000;

type Reader = Pick<AppDatabase, "select">;
type Writer = Pick<AppDatabase, "select" | "update" | "execute">;
export type ConnectionRow = typeof memberConnections.$inferSelect;

/** Neither accepted nor taken back. Its author reads the same thing for both. */
const UNANSWERED: ConnectionRow["status"][] = ["pending", "ignored"];

const since = (days: number) => sql`now() - make_interval(days => ${days})`;
const live = sql`${memberConnections.requestedAt} > ${since(CONNECTION_REQUEST_DAYS)}`;

/** Requests the viewer can still answer. */
const waitingFor = (viewerId: string) =>
  and(
    eq(memberConnections.recipientId, viewerId),
    eq(memberConnections.status, "pending"),
    live,
  );

const acceptedBy = (viewerId: string) =>
  and(
    eq(memberConnections.status, "accepted"),
    sql`${viewerId}::uuid IN (${memberConnections.requesterId}, ${memberConnections.recipientId})`,
  );

/** The person at the other end of a connection of this member. */
const otherEnd = (memberId: string) =>
  sql`CASE WHEN ${memberConnections.requesterId} = ${memberId}
    THEN ${memberConnections.recipientId} ELSE ${memberConnections.requesterId} END`;

export type PairState =
  | { state: "connected" }
  /** The viewer asked, and waits. */
  | { state: "outgoing" }
  /** The other person asked. */
  | { state: "incoming"; ignored: boolean }
  /** `tooSoon`: the viewer asked recently, or twice in a row for nothing. */
  | { state: "none"; tooSoon: boolean };

export function pairState(
  row: ConnectionRow | null,
  viewerId: string,
  now = Date.now(),
): PairState {
  if (!row) return { state: "none", tooSoon: false };
  if (row.status === "accepted") return { state: "connected" };
  const mine = row.requesterId === viewerId;
  const recent = row.requestedAt.getTime() + CONNECTION_REQUEST_DAYS * DAY_MS > now;
  if (recent && UNANSWERED.includes(row.status)) {
    return mine ? { state: "outgoing" } : { state: "incoming", ignored: row.status === "ignored" };
  }
  // A removed connection leaves nothing behind, and the limits are those of who asked.
  if (!mine || row.status === "removed") return { state: "none", tooSoon: false };
  return {
    state: "none",
    tooSoon: recent || row.unansweredCount >= CONNECTION_REQUESTS_IN_A_ROW,
  };
}

export async function findConnection(
  db: Reader,
  userAId: string,
  userBId: string,
): Promise<ConnectionRow | null> {
  const [row] = await db
    .select()
    .from(memberConnections)
    .where(eq(memberConnections.pairKey, directKeyFor(userAId, userBId)))
    .limit(1);
  return row ?? null;
}

/**
 * Decides one thing at a time for two members, until the transaction ends: two
 * crossed requests, a request and a block. The row may not exist yet.
 */
export async function lockPair(
  tx: Pick<AppDatabase, "execute">,
  userAId: string,
  userBId: string,
): Promise<void> {
  const key = `connection:${directKeyFor(userAId, userBId)}`;
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`);
}

/** Requests sent in the last 24 hours, cancelled ones included. */
export async function countRecentConnectionRequests(
  db: Reader,
  requesterId: string,
): Promise<number> {
  const [row] = await db
    .select({ total: count() })
    .from(memberConnections)
    .where(
      and(
        eq(memberConnections.requesterId, requesterId),
        sql`${memberConnections.requestedAt} > now() - interval '24 hours'`,
      ),
    );
  return Number(row?.total ?? 0);
}

/** A block: removes the connection, or cancels the request, whoever sent it. */
export async function endConnectionBetween(
  tx: Writer,
  userAId: string,
  userBId: string,
): Promise<void> {
  await lockPair(tx, userAId, userBId);
  const row = await findConnection(tx, userAId, userBId);
  if (!row || row.status === "cancelled" || row.status === "removed") return;
  await tx
    .update(memberConnections)
    .set({
      status: row.status === "accepted" ? "removed" : "cancelled",
      note: null,
      respondedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(memberConnections.id, row.id));
}

/** Requests received and not answered yet (sidebar count). */
export async function countConnectionRequests(db: Reader, viewerId: string): Promise<number> {
  const [row] = await db
    .select({ total: count() })
    .from(memberConnections)
    .where(waitingFor(viewerId));
  return Number(row?.total ?? 0);
}

const unseenBy = (viewerId: string) =>
  and(
    eq(memberConnections.requesterId, viewerId),
    eq(memberConnections.status, "accepted"),
    isNull(memberConnections.requesterSeenAt),
  );

/** Requests of the viewer accepted since they last opened `/crew` (sidebar count). */
export async function countConnectionAnswers(db: Reader, viewerId: string): Promise<number> {
  const [row] = await db
    .select({ total: count() })
    .from(memberConnections)
    .where(unseenBy(viewerId));
  return Number(row?.total ?? 0);
}

export async function markConnectionAnswersSeen(
  db: Pick<AppDatabase, "update">,
  viewerId: string,
): Promise<void> {
  await db
    .update(memberConnections)
    .set({ requesterSeenAt: new Date() })
    .where(unseenBy(viewerId));
}

export const memberColumns = {
  id: users.id,
  fullName: users.fullName,
  email: users.email,
  avatarUrl: users.avatarUrl,
  headline: users.headline,
};

export function toMember(
  row: Pick<typeof users.$inferSelect, keyof typeof memberColumns>,
): ConnectionMember {
  return {
    id: row.id,
    displayName: displayNameFromUser(row),
    ...(row.avatarUrl ? { avatarUrl: row.avatarUrl } : {}),
    ...(row.headline ? { headline: row.headline } : {}),
  };
}

export type ListPage<T> = { items: T[]; hasMore: boolean };

function toPage<T>(rows: T[]): ListPage<T> {
  return {
    items: rows.slice(0, CONNECTIONS_PAGE_SIZE),
    hasMore: rows.length > CONNECTIONS_PAGE_SIZE,
  };
}

const window = (page: number) => ({
  limit: CONNECTIONS_PAGE_SIZE + 1,
  offset: (page - 1) * CONNECTIONS_PAGE_SIZE,
});

/** The viewer's crew, newest first. */
export async function loadCrew(
  db: Reader,
  viewerId: string,
  page: number,
): Promise<ListPage<MemberConnection>> {
  const { limit, offset } = window(page);
  const rows = await db
    .select({ connection: memberConnections, member: memberColumns })
    .from(memberConnections)
    .innerJoin(users, eq(users.id, otherEnd(viewerId)))
    .where(acceptedBy(viewerId))
    .orderBy(desc(memberConnections.respondedAt), memberConnections.id)
    .limit(limit)
    .offset(offset);
  return toPage(
    rows.map(({ connection, member }) => ({
      member: toMember(member),
      since: (connection.respondedAt ?? connection.requestedAt).toISOString(),
      ...(connection.requesterId === viewerId && !connection.requesterSeenAt ?
        { unseen: true as const }
      : {}),
    })),
  );
}

/** Whether the viewer may see this member's crew: they are in it, and it is shown. */
export async function canSeeCrew(
  db: Reader,
  viewerId: string,
  owner: Pick<typeof users.$inferSelect, "id" | "connectionsVisibility">,
): Promise<boolean> {
  if (owner.connectionsVisibility !== "connections") return false;
  return (await findConnection(db, viewerId, owner.id))?.status === "accepted";
}

/**
 * What the viewer sees of someone else's crew, newest first. A link shows only
 * if both ends show theirs. The viewer is left out, and so is anyone with a
 * block between them.
 */
export async function loadVisibleCrew(
  db: Reader,
  viewerId: string,
  ownerId: string,
  page: number,
): Promise<ListPage<ConnectionMember>> {
  const { limit, offset } = window(page);
  const rows = await db
    .select({ member: memberColumns })
    .from(memberConnections)
    .innerJoin(users, eq(users.id, otherEnd(ownerId)))
    .where(
      and(
        acceptedBy(ownerId),
        eq(users.connectionsVisibility, "connections"),
        ne(users.id, viewerId),
        sql`NOT EXISTS (
          SELECT 1 FROM user_blocks b
          WHERE (b.blocker_id = ${viewerId} AND b.blocked_id = ${users.id})
             OR (b.blocker_id = ${users.id} AND b.blocked_id = ${viewerId})
        )`,
      ),
    )
    .orderBy(desc(memberConnections.respondedAt), memberConnections.id)
    .limit(limit)
    .offset(offset);
  return toPage(rows.map(({ member }) => toMember(member)));
}

/** Who asked the viewer, newest first. The context is added by the caller. */
export async function loadWaitingRequests(
  db: Reader,
  viewerId: string,
): Promise<IncomingConnectionRequest[]> {
  const rows = await db
    .select({ connection: memberConnections, member: memberColumns })
    .from(memberConnections)
    .innerJoin(users, eq(users.id, memberConnections.requesterId))
    .where(waitingFor(viewerId))
    .orderBy(desc(memberConnections.requestedAt), memberConnections.id);
  return rows.map(({ connection, member }) => ({
    member: toMember(member),
    requestedAt: connection.requestedAt.toISOString(),
    ...(connection.note ? { note: connection.note } : {}),
  }));
}

/**
 * What the viewer asked, newest first. An ignored request reads like the others.
 * One without an answer stays 30 more days, then leaves the list.
 */
export async function loadSentRequests(
  db: Reader,
  viewerId: string,
  page: number,
): Promise<ListPage<OutgoingConnectionRequest>> {
  const { limit, offset } = window(page);
  const rows = await db
    .select({
      requestedAt: memberConnections.requestedAt,
      waiting: sql<boolean>`${live}`,
      member: memberColumns,
    })
    .from(memberConnections)
    .innerJoin(users, eq(users.id, memberConnections.recipientId))
    .where(
      and(
        eq(memberConnections.requesterId, viewerId),
        inArray(memberConnections.status, UNANSWERED),
        sql`${memberConnections.requestedAt} > ${since(2 * CONNECTION_REQUEST_DAYS)}`,
      ),
    )
    .orderBy(desc(memberConnections.requestedAt), memberConnections.id)
    .limit(limit)
    .offset(offset);
  return toPage(
    rows.map(({ requestedAt, waiting, member }) => ({
      member: toMember(member),
      requestedAt: requestedAt.toISOString(),
      state: waiting ? ("waiting" as const) : ("expired" as const),
    })),
  );
}

const expiredNote = and(
  isNotNull(memberConnections.note),
  inArray(memberConnections.status, UNANSWERED),
  lte(memberConnections.requestedAt, since(CONNECTION_REQUEST_DAYS)),
);

/** The daily cleanup (`media:gc`): nobody reads these notes any more. */
export async function eraseExpiredNotes(
  db: Pick<AppDatabase, "select" | "update">,
  { dryRun }: { dryRun: boolean },
): Promise<number> {
  if (dryRun) {
    const [row] = await db.select({ total: count() }).from(memberConnections).where(expiredNote);
    return Number(row?.total ?? 0);
  }
  const erased = await db
    .update(memberConnections)
    .set({ note: null, updatedAt: new Date() })
    .where(expiredNote)
    .returning({ id: memberConnections.id });
  return erased.length;
}
