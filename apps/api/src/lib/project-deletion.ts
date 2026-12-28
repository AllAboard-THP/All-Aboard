/** Soft delete of a project, by its owner, an admin, or an admin handling a report. */
import { and, eq, inArray, isNull } from "drizzle-orm";
import type { AppDatabase } from "../db/client.js";
import {
  projectReports,
  projects,
  projectVoteContributors,
  projectVotes,
} from "../db/schema.js";
import { closeProjectApplications } from "./project-spots.js";
import { cancelUnsignedDeposits, INCLUSION_SOURCE } from "../intuition/unsigned-deposits.js";

type Tx = Parameters<Parameters<AppDatabase["transaction"]>[0]>[0];

/**
 * `handledBy`: the admin acting on a report, recorded on the reports it closes.
 * Returns the cover versions to hand to `releaseCovers` once committed.
 */
export async function softDeleteProject(
  tx: Tx,
  projectId: string,
  handledBy: string | null = null,
): Promise<Array<string | null>> {
  const now = new Date();
  // First: it locks the row, so a report sent at the same time is closed below or refused.
  const [project] = await tx
    .select({ coverVersion: projects.coverVersion })
    .from(projects)
    .where(eq(projects.id, projectId))
    .for("update");
  await tx
    .update(projects)
    .set({ deletedAt: now, updatedAt: now, coverVersion: null, coverAlt: null })
    .where(and(eq(projects.id, projectId), isNull(projects.deletedAt)));
  // +1s go with the project: drop the deposits their voters had not signed
  // yet. Signed positions stay on-chain as history, and a withdrawal still
  // to sign keeps its redeem.
  const votes = tx
    .select({ id: projectVotes.id })
    .from(projectVotes)
    .where(eq(projectVotes.projectId, projectId));
  await cancelUnsignedDeposits(tx, "project_vote", votes);
  await cancelUnsignedDeposits(
    tx,
    INCLUSION_SOURCE,
    tx
      .select({ id: projectVoteContributors.id })
      .from(projectVoteContributors)
      .where(inArray(projectVoteContributors.voteId, votes)),
  );
  await closeProjectApplications(tx, projectId);
  // Nothing is left to look at.
  await tx
    .update(projectReports)
    .set({ status: "resolved", handledBy, handledAt: now })
    .where(and(eq(projectReports.projectId, projectId), eq(projectReports.status, "open")));
  const reported = await tx
    .selectDistinct({ version: projectReports.snapshotCoverVersion })
    .from(projectReports)
    .where(eq(projectReports.projectId, projectId));
  return [project?.coverVersion ?? null, ...reported.map((row) => row.version)];
}
