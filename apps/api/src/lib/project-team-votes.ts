/**
 * A +1 supports the whole team (Docs/product/projects.md, slice 10): the owner
 * always, and the co-contributors listed in `project_vote_contributors`. A +1
 * never extends by itself to someone who joins later.
 */
import { and, asc, eq, inArray, isNotNull, isNull, notExists, sql } from "drizzle-orm";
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
type DistinctReader = Pick<AppDatabase, "select" | "selectDistinct">;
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
 * Who vouches for each skill of some members, over the projects they own (every
 * skill) and those they contribute to (the skills they ticked, on the +1s that
 * include them). One row per member, skill and voter.
 */
export async function loadVouchers(
  db: DistinctReader,
  /** Null: every member. Then name the skills. */
  userIds: string[] | null,
  /** Only these skills. */
  skillIds?: string[],
): Promise<{ userId: string; skillId: string; voterId: string }[]> {
  if (userIds?.length === 0 || skillIds?.length === 0) return [];
  const live = and(
    isNull(projects.deletedAt),
    isNull(projectVotes.revokedAt),
    skillIds ? inArray(projectVoteSkills.skillId, skillIds) : undefined,
  );
  const skillStillOnProject = and(
    eq(projectSkills.projectId, projects.id),
    eq(projectSkills.skillId, projectVoteSkills.skillId),
  );
  const [owned, contributed] = await Promise.all([
    db
      .selectDistinct({
        userId: projects.ownerId,
        skillId: projectVoteSkills.skillId,
        voterId: projectVotes.voterId,
      })
      .from(projects)
      .innerJoin(projectVotes, eq(projectVotes.projectId, projects.id))
      .innerJoin(projectVoteSkills, eq(projectVoteSkills.voteId, projectVotes.id))
      .innerJoin(projectSkills, skillStillOnProject)
      .where(and(userIds ? inArray(projects.ownerId, userIds) : undefined, live)),
    db
      .selectDistinct({
        userId: projectContributors.userId,
        skillId: projectVoteSkills.skillId,
        voterId: projectVotes.voterId,
      })
      .from(projectContributors)
      .innerJoin(projects, eq(projectContributors.projectId, projects.id))
      .innerJoin(
        projectVoteContributors,
        and(
          eq(projectVoteContributors.contributorId, projectContributors.id),
          isNull(projectVoteContributors.revokedAt),
        ),
      )
      .innerJoin(projectVotes, eq(projectVoteContributors.voteId, projectVotes.id))
      .innerJoin(projectVoteSkills, eq(projectVoteSkills.voteId, projectVotes.id))
      .innerJoin(projectSkills, skillStillOnProject)
      .innerJoin(
        projectContributorSkills,
        and(
          eq(projectContributorSkills.contributorId, projectContributors.id),
          eq(projectContributorSkills.skillId, projectVoteSkills.skillId),
        ),
      )
      .where(
        and(
          userIds ? inArray(projectContributors.userId, userIds) : undefined,
          eq(projectContributors.status, "accepted"),
          live,
        ),
      ),
  ]);
  // The same person can vouch through a project they own and another one.
  const seen = new Map(
    [...owned, ...contributed].map((row) => [`${row.userId} ${row.skillId} ${row.voterId}`, row]),
  );
  return [...seen.values()];
}

/** "Recognised through their projects": distinct members vouching for each skill. */
export async function countMemberVouches(
  db: DistinctReader,
  userId: string,
): Promise<{ skill: Skill; voters: number }[]> {
  const voters = new Map<string, number>();
  for (const { skillId } of await loadVouchers(db, [userId])) {
    voters.set(skillId, (voters.get(skillId) ?? 0) + 1);
  }
  if (voters.size === 0) return [];
  const rows = await db
    .select()
    .from(skills)
    .where(inArray(skills.id, [...voters.keys()]))
    .orderBy(asc(skills.label));
  return rows
    .map(({ id, slug, label, active }) => ({
      skill: { id, slug, label, active },
      voters: voters.get(id)!,
    }))
    .sort((a, b) => b.voters - a.voters);
}
