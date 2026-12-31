import {
  and,
  count,
  desc,
  eq,
  ilike,
  inArray,
  isNull,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import type { FeedState } from "@allaboard/types";
import type { AppDatabase } from "../db/client.js";
import { helpRequests, subjects } from "../db/schema.js";
import type { FeedQueryParams } from "./schemas.js";

/** Contenu masqué du fil public (modération + soft delete). */
export const feedPublicVisibility = and(
  eq(helpRequests.flaggedForModeration, false),
  isNull(helpRequests.deletedAt),
)!;

/** Requests that still wait for help: visible to members and not solved. */
export const openRequests = and(
  feedPublicVisibility,
  eq(helpRequests.status, "open"),
)!;

/** What each filter of the feed keeps. A solved request is no longer urgent. */
const FEED_STATE_CONDITIONS: Record<FeedState, SQL> = {
  open: openRequests,
  unanswered: and(openRequests, eq(helpRequests.responsesCount, 0))!,
  urgent: and(openRequests, eq(helpRequests.urgent, true))!,
  resolved: eq(helpRequests.status, "resolved"),
};

/** The text as it is written: `%`, `_` and `\\` find themselves. */
export function contains(text: string): string {
  return `%${text.replace(/[\\%_]/g, "\\$&")}%`;
}

export function buildFeedConditions(params: FeedQueryParams): SQL | undefined {
  const conditions: SQL[] = [feedPublicVisibility];

  if (params.state) conditions.push(FEED_STATE_CONDITIONS[params.state]);

  if (params.tag) {
    conditions.push(
      sql`EXISTS (
        SELECT 1 FROM unnest(${helpRequests.tags}) AS t
        WHERE lower(trim(t)) = ${params.tag}
      )`,
    );
  }

  if (params.q) {
    const pattern = contains(params.q);
    // A tag is often searched as it is shown: "#react".
    const tagPattern = contains(params.q.replace(/^#/, ""));
    conditions.push(
      or(
        ilike(helpRequests.title, pattern),
        ilike(helpRequests.body, pattern),
        sql`EXISTS (SELECT 1 FROM unnest(${helpRequests.tags}) AS t WHERE t ILIKE ${tagPattern})`,
      )!,
    );
  }

  return and(...conditions);
}

export async function resolveSubjectIdBySlug(
  db: AppDatabase,
  slug: string,
): Promise<string | null> {
  const rows = await db
    .select({ id: subjects.id })
    .from(subjects)
    .where(eq(subjects.slug, slug))
    .limit(1);
  return rows[0]?.id ?? null;
}

export async function countFeedItems(
  db: AppDatabase,
  params: FeedQueryParams,
  subjectId?: string | null,
): Promise<number> {
  const conditions = buildFeedConditions(params);
  const subjectCond = subjectId
    ? eq(helpRequests.subjectId, subjectId)
    : undefined;
  const where = subjectCond ? and(conditions, subjectCond) : conditions;

  const query = db.select({ value: count() }).from(helpRequests);
  const rows = where ? await query.where(where) : await query;
  return Number(rows[0]?.value ?? 0);
}

export async function fetchFeedRows(
  db: AppDatabase,
  params: FeedQueryParams,
  subjectId?: string | null,
) {
  const conditions = buildFeedConditions(params);
  const subjectCond = subjectId
    ? eq(helpRequests.subjectId, subjectId)
    : undefined;
  const where = subjectCond ? and(conditions, subjectCond) : conditions;

  const base = db
    .select({
      helpRequest: helpRequests,
      subject: subjects,
    })
    .from(helpRequests)
    .leftJoin(subjects, eq(helpRequests.subjectId, subjects.id))
    .orderBy(desc(helpRequests.createdAt))
    .limit(params.limit)
    .offset(params.offset);

  return where ? base.where(where) : base;
}

export async function fetchUnansweredRows(db: AppDatabase, limit = 5) {
  return db
    .select({
      helpRequest: helpRequests,
      subject: subjects,
    })
    .from(helpRequests)
    .leftJoin(subjects, eq(helpRequests.subjectId, subjects.id))
    .where(FEED_STATE_CONDITIONS.unanswered)
    .orderBy(desc(helpRequests.createdAt))
    .limit(limit);
}

export const mentorFeedWhere = and(
  openRequests,
  sql`(
    cardinality(${helpRequests.tags}) > 0
    OR ${helpRequests.mentorHelpRequested} = true
  )`,
)!;

/** These requests with their subject, newest first. */
export async function fetchFeedRowsById(db: AppDatabase, ids: string[]) {
  if (ids.length === 0) return [];
  return db
    .select({ helpRequest: helpRequests, subject: subjects })
    .from(helpRequests)
    .leftJoin(subjects, eq(helpRequests.subjectId, subjects.id))
    .where(inArray(helpRequests.id, ids))
    .orderBy(desc(helpRequests.createdAt));
}
