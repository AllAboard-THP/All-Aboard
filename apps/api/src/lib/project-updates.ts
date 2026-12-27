/**
 * Updates written by the team of a project (Docs/product/projects.md, slice
 * 19). A deleted one loses its text at once; its row counts for the daily limit.
 */
import { and, count, desc, eq, gt, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import type { MissionPerson, ProjectUpdate } from "@allaboard/types";
import type { AppDatabase } from "../db/client.js";
import { projects, projectUpdates, users, type ReportedUpdate } from "../db/schema.js";
import { rowToPerson } from "./missions-query.js";
import { findContributor } from "./project-team.js";

/** Updates one member can post in a rolling 24 hours, all projects together. */
export const PROJECT_UPDATES_PER_DAY = 3;
/** Updates on the project page. */
export const PROJECT_UPDATES_SHOWN = 20;
/** Updates kept with a report. */
const REPORTED_UPDATES = 5;

const DAY_MS = 24 * 60 * 60 * 1000;

type Reader = Pick<AppDatabase, "select" | "selectDistinctOn">;
export type ProjectUpdateRow = typeof projectUpdates.$inferSelect;

const visible = and(isNull(projectUpdates.deletedAt), isNotNull(projectUpdates.body))!;

const person = {
  id: users.id,
  fullName: users.fullName,
  email: users.email,
  avatarUrl: users.avatarUrl,
};

/** The owner, and co-contributors once credited: not someone who just joined. */
export async function writesUpdates(
  db: Pick<AppDatabase, "select">,
  project: { id: string; ownerId: string },
  userId: string,
): Promise<boolean> {
  if (project.ownerId === userId) return true;
  const row = await findContributor(db, project.id, userId);
  return row?.status === "accepted" && row.confirmedAt !== null;
}

export async function findUpdate(
  db: Pick<AppDatabase, "select">,
  projectId: string,
  updateId: string,
): Promise<ProjectUpdateRow | null> {
  const [row] = await db
    .select()
    .from(projectUpdates)
    .where(
      and(eq(projectUpdates.id, updateId), eq(projectUpdates.projectId, projectId), visible),
    );
  return row ?? null;
}

/** Updates the member posted in the last 24 hours, deleted ones included. */
export async function countRecentUpdates(
  db: Pick<AppDatabase, "select">,
  authorId: string,
): Promise<number> {
  const [row] = await db
    .select({ value: count() })
    .from(projectUpdates)
    .where(
      and(
        eq(projectUpdates.authorId, authorId),
        gt(projectUpdates.createdAt, new Date(Date.now() - DAY_MS)),
      ),
    );
  return row?.value ?? 0;
}

/** Public: the latest updates of a project, newest first. */
export async function loadUpdates(
  db: Pick<AppDatabase, "select">,
  projectId: string,
): Promise<ProjectUpdate[]> {
  const rows = await db
    .select({ update: projectUpdates, person })
    .from(projectUpdates)
    .innerJoin(users, eq(projectUpdates.authorId, users.id))
    .where(and(eq(projectUpdates.projectId, projectId), visible))
    .orderBy(desc(projectUpdates.createdAt), desc(projectUpdates.id))
    .limit(PROJECT_UPDATES_SHOWN);
  return rows.map(({ update, person: author }) => ({
    id: update.id,
    body: update.body!,
    author: rowToPerson(author),
    createdAt: update.createdAt.toISOString(),
    ...(update.editedAt ? { editedAt: update.editedAt.toISOString() } : {}),
  }));
}

/** When the latest update of the project in the current row was posted. Null: none. */
export const latestUpdateDate = sql`(
  select max(${projectUpdates.createdAt}) from ${projectUpdates}
  where ${projectUpdates.projectId} = ${projects.id} and ${visible}
)`;

/** That update, per project: its line in the feed. */
export async function loadLatestUpdates(
  db: Reader,
  projectIds: string[],
): Promise<Map<string, { body: string; createdAt: Date; author: MissionPerson }>> {
  const rows = await db
    .selectDistinctOn([projectUpdates.projectId], { update: projectUpdates, person })
    .from(projectUpdates)
    .innerJoin(users, eq(projectUpdates.authorId, users.id))
    .where(and(inArray(projectUpdates.projectId, projectIds), visible))
    .orderBy(projectUpdates.projectId, desc(projectUpdates.createdAt), desc(projectUpdates.id));
  return new Map(
    rows.map(({ update, person: author }) => [
      update.projectId,
      { body: update.body!, createdAt: update.createdAt, author: rowToPerson(author) },
    ]),
  );
}

/** The copy a report keeps. */
export async function updatesToReport(
  db: Pick<AppDatabase, "select">,
  projectId: string,
): Promise<ReportedUpdate[]> {
  const rows = await db
    .select()
    .from(projectUpdates)
    .where(and(eq(projectUpdates.projectId, projectId), visible))
    .orderBy(desc(projectUpdates.createdAt), desc(projectUpdates.id))
    .limit(REPORTED_UPDATES);
  return rows.map((row) => ({
    authorId: row.authorId,
    body: row.body!,
    createdAt: row.createdAt.toISOString(),
  }));
}
