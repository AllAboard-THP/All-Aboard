/** A member joins a project's team (Docs/product/projects.md, slices 9 and 16). */
import { and, eq, isNull, sql } from "drizzle-orm";
import { projectContributors, projectSkills, projectVotes } from "../db/schema.js";
import { openContributorPositions } from "../intuition/project-team-positions.js";
import type { Tx } from "../lib/project-change.js";
import { withdrawMemberApplications } from "../lib/project-spots.js";
import { contributorSkillIds, setContributorSkills } from "../lib/project-team-votes.js";
import { withdrawVote } from "../routes/projects.js";
import { queueNewContributor } from "./project-repo-check.js";

/**
 * Call it with the project row locked, and the seat checked.
 *
 * An invitation says "I built this with them": the contribution is confirmed.
 * A spot says "they would like to build this with me": no credit until the
 * owner confirms. Someone confirmed once stays so.
 */
export async function joinTeam(
  tx: Tx,
  project: { id: string; ownerId: string },
  userId: string,
  how:
    /** Skills they ticked, already checked. They replace the list. */
    | { through: "invitation"; skillIds?: string[] }
    /** Skills the spot wants. Those of the project are ticked for them. */
    | { through: "spot"; skillIds: string[] },
): Promise<void> {
  const now = new Date();
  const joined = { status: "accepted" as const, statusChangedAt: now, updatedAt: now };
  const invited = how.through === "invitation";
  const [row] = await tx
    .insert(projectContributors)
    .values({ projectId: project.id, userId, ...joined, confirmedAt: invited ? now : null })
    .onConflictDoUpdate({
      target: [projectContributors.projectId, projectContributors.userId],
      set: {
        ...joined,
        ...(invited ?
          { confirmedAt: sql`coalesce(${projectContributors.confirmedAt}, now())` }
        : {}),
      },
    })
    .returning();

  if (how.through === "invitation") {
    if (how.skillIds) await setContributorSkills(tx, row!.id, how.skillIds);
  } else if (how.skillIds.length > 0) {
    const onProject = await tx
      .select({ id: projectSkills.skillId })
      .from(projectSkills)
      .where(eq(projectSkills.projectId, project.id));
    const wanted = onProject.map((one) => one.id).filter((id) => how.skillIds.includes(id));
    const held = await contributorSkillIds(tx, row!);
    await setContributorSkills(tx, row!.id, [...new Set([...held, ...wanted])]);
  }

  // A team member cannot +1 their project. No daily limit on this withdrawal.
  const [vote] = await tx
    .select()
    .from(projectVotes)
    .where(
      and(
        eq(projectVotes.projectId, project.id),
        eq(projectVotes.voterId, userId),
        isNull(projectVotes.revokedAt),
      ),
    );
  if (vote) await withdrawVote(tx, project, vote);
  // Back on the team: the +1s that still include them get their deposit again
  // (slice 11). Nothing on-chain for someone who joins for the first time.
  await openContributorPositions(tx, row!.id);
  await withdrawMemberApplications(tx, project.id, userId);
  await queueNewContributor(tx, project.id, userId);
}
