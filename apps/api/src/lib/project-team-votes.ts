/**
 * A +1 supports the whole team (Docs/product/projects.md, slice 10): the owner
 * always, and the co-contributors listed in `project_vote_contributors`. A +1
 * never extends by itself to someone who joins later.
 */
import { and, asc, desc, eq, exists, inArray, isNotNull, isNull, notExists, or, sql } from "drizzle-orm";
import type { Skill } from "@allaboard/types";
import type { AppDatabase } from "../db/client.js";
import {
  projectContributors,
  projectContributorSkills,
  projects,
  projectSkills,
  projectVoteContributors,
  projectVotes,
  projectVoteSkills,
  skills,
} from "../db/schema.js";

type Reader = Pick<AppDatabase, "select">;
type Writer = Pick<AppDatabase, "select" | "insert" | "update" | "delete">;

/**
 * Members of the team an active +1 does not include, in the order they joined.
 * Someone whose contribution is not confirmed yet is not one of them (slice 16).
 */
export async function missingFromVote(
  db: Reader,
  vote: { id: string; projectId: string },
): Promise<{ contributorId: string; userId: string }[]> {
  return db
    .select({ contributorId: projectContributors.id, userId: projectContributors.userId })
    .from(projectContributors)
    .where(
      and(
        eq(projectContributors.projectId, vote.projectId),
        eq(projectContributors.status, "accepted"),
        isNotNull(projectContributors.confirmedAt),
        notExists(
          db
            .select({ one: sql`1` })
            .from(projectVoteContributors)
            .where(
              and(
                eq(projectVoteContributors.contributorId, projectContributors.id),
                eq(projectVoteContributors.voteId, vote.id),
                isNull(projectVoteContributors.revokedAt),
              ),
            ),
        ),
      ),
    )
    .orderBy(asc(projectContributors.statusChangedAt), asc(projectContributors.id));
}

/** Adds the current team to a +1. A withdrawn row is reopened, never recreated. */
export async function includeTeam(
  tx: Writer,
  vote: { id: string; projectId: string },
): Promise<void> {
  const missing = await missingFromVote(tx, vote);
  if (missing.length === 0) return;
  await tx
    .insert(projectVoteContributors)
    .values(missing.map(({ contributorId }) => ({ voteId: vote.id, contributorId })))
    .onConflictDoUpdate({
      target: [projectVoteContributors.voteId, projectVoteContributors.contributorId],
      set: { revokedAt: null },
    });
}

/**
 * Withdrawing a +1 withdraws it for everyone, former co-contributors included.
 * Returns the rows it closed: their deposits must be taken back.
 */
export async function excludeEveryone(tx: Writer, voteId: string, now: Date): Promise<string[]> {
  const rows = await tx
    .update(projectVoteContributors)
    .set({ revokedAt: now })
    .where(
      and(eq(projectVoteContributors.voteId, voteId), isNull(projectVoteContributors.revokedAt)),
    )
    .returning({ id: projectVoteContributors.id });
  return rows.map((row) => row.id);
}

/** Skills a co-contributor says they worked with, limited to the project's. */
export async function contributorSkillIds(
  db: Reader,
  contributor: { id: string; projectId: string },
): Promise<string[]> {
  const rows = await db
    .select({ skillId: projectContributorSkills.skillId })
    .from(projectContributorSkills)
    .innerJoin(
      projectSkills,
      and(
        eq(projectSkills.projectId, contributor.projectId),
        eq(projectSkills.skillId, projectContributorSkills.skillId),
      ),
    )
    .where(eq(projectContributorSkills.contributorId, contributor.id));
  return rows.map((row) => row.skillId).sort();
}

/** Replaces the skills a co-contributor worked with. */
export async function setContributorSkills(
  tx: Writer,
  contributorId: string,
  skillIds: string[],
): Promise<void> {
  await tx
    .delete(projectContributorSkills)
    .where(eq(projectContributorSkills.contributorId, contributorId));
  if (skillIds.length > 0) {
    await tx
      .insert(projectContributorSkills)
      .values(skillIds.map((skillId) => ({ contributorId, skillId })));
  }
}

/**
 * "Recognised through their projects": distinct members vouching for each
 * skill, over the projects the member owns (every skill) and those they
 * contribute to (the skills they ticked, on the +1s that include them).
 */
export async function countMemberVouches(
  db: Reader,
  userId: string,
): Promise<{ skill: Skill; voters: number }[]> {
  const contributed = exists(
    db
      .select({ one: sql`1` })
      .from(projectContributors)
      .innerJoin(
        projectContributorSkills,
        and(
          eq(projectContributorSkills.contributorId, projectContributors.id),
          eq(projectContributorSkills.skillId, projectVoteSkills.skillId),
        ),
      )
      .innerJoin(
        projectVoteContributors,
        and(
          eq(projectVoteContributors.contributorId, projectContributors.id),
          eq(projectVoteContributors.voteId, projectVotes.id),
          isNull(projectVoteContributors.revokedAt),
        ),
      )
      .where(
        and(
          eq(projectContributors.projectId, projects.id),
          eq(projectContributors.userId, userId),
          eq(projectContributors.status, "accepted"),
        ),
      ),
  );
  const voters = sql<number>`count(distinct ${projectVotes.voterId})::int`;
  const rows = await db
    .select({ skill: skills, voters })
    .from(projectVoteSkills)
    .innerJoin(projectVotes, eq(projectVoteSkills.voteId, projectVotes.id))
    .innerJoin(projects, eq(projectVotes.projectId, projects.id))
    .innerJoin(
      projectSkills,
      and(
        eq(projectSkills.projectId, projects.id),
        eq(projectSkills.skillId, projectVoteSkills.skillId),
      ),
    )
    .innerJoin(skills, eq(projectVoteSkills.skillId, skills.id))
    .where(
      and(
        // Narrow to the member's projects first: the vote tables have no user index for this.
        or(
          eq(projects.ownerId, userId),
          and(
            inArray(
              projects.id,
              db
                .select({ id: projectContributors.projectId })
                .from(projectContributors)
                .where(eq(projectContributors.userId, userId)),
            ),
            contributed,
          ),
        ),
        isNull(projects.deletedAt),
        isNull(projectVotes.revokedAt),
      ),
    )
    .groupBy(skills.id)
    .orderBy(desc(sql`count(distinct ${projectVotes.voterId})`), asc(skills.label));
  return rows.map(({ skill, voters: value }) => ({
    skill: { id: skill.id, slug: skill.slug, label: skill.label, active: skill.active },
    voters: value,
  }));
}
