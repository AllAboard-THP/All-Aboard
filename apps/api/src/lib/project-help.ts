/**
 * "Looking for help" (Docs/product/projects.md, slice 8): help requests opened
 * by the owner for their project. Computed on read, nothing stored on projects.
 */
import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import type { HelpRequestProject, ProjectHelpRequest } from "@allaboard/types";
import type { AppDatabase } from "../db/client.js";
import { helpRequests, projects } from "../db/schema.js";
import { feedPublicVisibility } from "./feed-query.js";

/** A request keeps its project "looking for help" for this many days. */
export const PROJECT_CALL_DAYS = 30;

/** Active calls listed on the project page. */
export const PROJECT_CALLS_SHOWN = 5;

/** The one definition of an active call: open, visible in the feed, recent. */
export const activeCall = and(
  feedPublicVisibility,
  eq(helpRequests.status, "open"),
  sql`${helpRequests.createdAt} > now() - make_interval(days => ${PROJECT_CALL_DAYS})`,
)!;

/** Which of these projects are looking for help. */
export async function projectsLookingForHelp(
  db: AppDatabase,
  projectIds: string[],
): Promise<Set<string>> {
  if (projectIds.length === 0) return new Set();
  const rows = await db
    .selectDistinct({ projectId: helpRequests.projectId })
    .from(helpRequests)
    .where(and(inArray(helpRequests.projectId, projectIds), activeCall));
  return new Set(rows.map((row) => row.projectId!));
}

/** Active calls of one project, newest first. */
export async function loadProjectCalls(
  db: AppDatabase,
  projectId: string,
): Promise<ProjectHelpRequest[]> {
  const rows = await db
    .select({
      id: helpRequests.id,
      title: helpRequests.title,
      createdAt: helpRequests.createdAt,
      responsesCount: helpRequests.responsesCount,
      urgent: helpRequests.urgent,
    })
    .from(helpRequests)
    .where(and(eq(helpRequests.projectId, projectId), activeCall))
    .orderBy(desc(helpRequests.createdAt), desc(helpRequests.id))
    .limit(PROJECT_CALLS_SHOWN);
  return rows.map((row) => ({ ...row, createdAt: row.createdAt.toISOString() }));
}

/** Projects named by help requests, by id. Deleted projects are left out. */
export async function loadRequestProjects(
  db: AppDatabase,
  projectIds: Array<string | null>,
): Promise<Map<string, HelpRequestProject>> {
  const ids = [...new Set(projectIds.filter((id): id is string => id !== null))];
  if (ids.length === 0) return new Map();
  const rows = await db
    .select({ id: projects.id, title: projects.title })
    .from(projects)
    .where(and(inArray(projects.id, ids), isNull(projects.deletedAt)));
  return new Map(rows.map((row) => [row.id, row]));
}
