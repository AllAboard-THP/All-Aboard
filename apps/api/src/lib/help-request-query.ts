import { and, count, desc, eq, gt } from "drizzle-orm";
import type { HelpRequest } from "@allaboard/types";
import type { AppDatabase } from "../db/client.js";
import { bookmarks, helpRequests, subjects } from "../db/schema.js";
import { feedPublicVisibility } from "./feed-query.js";
import { rowToHelpRequest } from "./mappers.js";

export async function loadHelpRequestRow(db: AppDatabase, id: string) {
  const rows = await db
    .select({
      helpRequest: helpRequests,
      subject: subjects,
    })
    .from(helpRequests)
    .leftJoin(subjects, eq(helpRequests.subjectId, subjects.id))
    .where(eq(helpRequests.id, id))
    .limit(1);
  return rows[0];
}

export async function fetchHelpRequestsForAuthor(
  db: AppDatabase,
  authorId: string,
  limit = 100,
): Promise<HelpRequest[]> {
  const rows = await db
    .select({
      helpRequest: helpRequests,
      subject: subjects,
    })
    .from(helpRequests)
    .leftJoin(subjects, eq(helpRequests.subjectId, subjects.id))
    .where(eq(helpRequests.authorId, authorId))
    .orderBy(desc(helpRequests.createdAt))
    .limit(limit);
  return rows.map(({ helpRequest, subject }) =>
    rowToHelpRequest(helpRequest, subject),
  );
}

/** How many of the author's help requests received at least one response. */
export async function countAnsweredHelpRequestsForAuthor(
  db: AppDatabase,
  authorId: string,
): Promise<number> {
  const rows = await db
    .select({ total: count() })
    .from(helpRequests)
    .where(
      and(
        eq(helpRequests.authorId, authorId),
        gt(helpRequests.responsesCount, 0),
      ),
    );
  return Number(rows[0]?.total ?? 0);
}

export async function fetchBookmarkedHelpRequests(
  db: AppDatabase,
  userId: string,
  limit = 100,
): Promise<HelpRequest[]> {
  const rows = await db
    .select({
      helpRequest: helpRequests,
      subject: subjects,
    })
    .from(bookmarks)
    .innerJoin(helpRequests, eq(bookmarks.helpRequestId, helpRequests.id))
    .leftJoin(subjects, eq(helpRequests.subjectId, subjects.id))
    .where(
      and(eq(bookmarks.userId, userId), feedPublicVisibility),
    )
    .orderBy(desc(bookmarks.createdAt))
    .limit(limit);
  return rows.map(({ helpRequest, subject }) =>
    rowToHelpRequest(helpRequest, subject),
  );
}

/** Whether members can open it: neither deleted nor held by moderation. */
export async function isHelpRequestVisible(
  db: AppDatabase,
  id: string,
): Promise<boolean> {
  const rows = await db
    .select({ id: helpRequests.id })
    .from(helpRequests)
    .where(and(eq(helpRequests.id, id), feedPublicVisibility))
    .limit(1);
  return rows.length > 0;
}
