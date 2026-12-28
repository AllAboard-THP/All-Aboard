/** Life of a project cover (Docs/product/projects.md, slice 13): who still needs its files. */
import { and, eq, inArray } from "drizzle-orm";
import type { FastifyBaseLogger } from "fastify";
import type { AppDatabase } from "../db/client.js";
import { projectReports, projects } from "../db/schema.js";
import { getProjectCoverStorage } from "./project-cover-storage.js";

type Tx = Parameters<Parameters<AppDatabase["transaction"]>[0]>[0];

/**
 * Takes the cover off a project. `byModeration` tells the owner about it, on
 * the edit page, until they add another one. Returns the version it had.
 */
export async function clearProjectCover(
  tx: Tx,
  projectId: string,
  options: { byModeration: boolean; onlyVersion?: string | null },
): Promise<string | null> {
  const [project] = await tx
    .select({ coverVersion: projects.coverVersion, deletedAt: projects.deletedAt })
    .from(projects)
    .where(eq(projects.id, projectId))
    .for("update");
  if (!project?.coverVersion || project.deletedAt) return null;
  if (options.onlyVersion !== undefined && options.onlyVersion !== project.coverVersion) {
    return null;
  }
  const now = new Date();
  await tx
    .update(projects)
    .set({
      coverVersion: null,
      coverAlt: null,
      updatedAt: now,
      ...(options.byModeration ? { coverRemovedAt: now } : {}),
    })
    .where(eq(projects.id, projectId));
  return project.coverVersion;
}

/**
 * Deletes the files of these versions, except the one the project shows and
 * those an open report still names. Call it once the change is committed.
 * A storage failure leaves files nobody can reach: it is logged, not raised.
 */
export async function releaseCovers(
  db: AppDatabase,
  log: Pick<FastifyBaseLogger, "warn">,
  projectId: string,
  versions: Array<string | null>,
): Promise<void> {
  const candidates = [...new Set(versions)].filter((one): one is string => one !== null);
  if (candidates.length === 0) return;
  const free = await db.transaction(async (tx) => {
    // The lock a report takes too: none can name the current version meanwhile.
    const [project] = await tx
      .select({ coverVersion: projects.coverVersion })
      .from(projects)
      .where(eq(projects.id, projectId))
      .for("update");
    const held = await tx
      .select({ version: projectReports.snapshotCoverVersion })
      .from(projectReports)
      .where(
        and(
          inArray(projectReports.snapshotCoverVersion, candidates),
          eq(projectReports.status, "open"),
        ),
      );
    const needed = new Set([project?.coverVersion, ...held.map((row) => row.version)]);
    const unused = candidates.filter((one) => !needed.has(one));
    if (unused.length > 0) {
      // Closed reports stop naming files that are gone.
      await tx
        .update(projectReports)
        .set({ snapshotCoverVersion: null })
        .where(inArray(projectReports.snapshotCoverVersion, unused));
    }
    return unused;
  });
  for (const version of free) {
    try {
      await getProjectCoverStorage().delete(projectId, version);
    } catch (error) {
      log.warn({ err: error, projectId, version }, "project cover files not deleted");
    }
  }
}
