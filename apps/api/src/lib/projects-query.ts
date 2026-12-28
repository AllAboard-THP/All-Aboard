/**
 * Read side of projects (Docs/product/projects.md): rows to API shapes, with
 * owner and skills loaded in batched queries. Deleted projects are never read.
 */
import { and, count, desc, eq, inArray, isNull, or, sql, type SQL } from "drizzle-orm";
import type {
  Project,
  ProjectSkillVouch,
  ProjectVoteSignature,
} from "@allaboard/types";
import type { AppDatabase } from "../db/client.js";
import {
  memberAccounts,
  memberAttestations,
  memberUserOperations,
  projects,
  projectSkills,
  projectVoteContributors,
  projectVotes,
  projectVoteSkills,
  users,
} from "../db/schema.js";
import { INCLUSION_SOURCE } from "../intuition/unsigned-deposits.js";
import { rowToPerson } from "./missions-query.js";
import { loadProjectCalls, projectsLookingForHelp } from "./project-help.js";
import { projectProof } from "./project-proof.js";
import { loadSkillsByProject } from "./project-skills.js";
import { expiresAt, findContributor, isLiveInvitation, loadContributors } from "./project-team.js";
import { loadOpenSpots, loadOpenSpotsByProject } from "./project-spots.js";
import { loadRepoCheck, loadRepoProofs, loadRepositories } from "./repo-proofs.js";
import { contributorSkillIds, missingFromVote } from "./project-team-votes.js";
import { loadUpdates } from "./project-updates.js";

export type ProjectRow = typeof projects.$inferSelect;

/**
 * The voter's deposits for an active +1 (ADR 0011 §2c): the owner's, with its
 * account and transaction once signed, and one per co-contributor it includes
 * (slice 11). The least advanced one gives the status.
 */
export async function projectVoteSignature(
  db: AppDatabase,
  voteId: string,
): Promise<ProjectVoteSignature | null> {
  const rows = await db
    .select({
      sourceType: memberAttestations.sourceType,
      sourceId: memberAttestations.sourceId,
      action: memberAttestations.action,
      status: memberAttestations.status,
      account: memberAccounts.address,
      txHash: memberUserOperations.txHash,
    })
    .from(memberAttestations)
    .leftJoin(memberAccounts, eq(memberAttestations.accountId, memberAccounts.id))
    .leftJoin(memberUserOperations, eq(memberAttestations.operationId, memberUserOperations.id))
    .where(
      and(
        or(
          and(
            eq(memberAttestations.sourceType, "project_vote"),
            eq(memberAttestations.sourceId, voteId),
          ),
          and(
            eq(memberAttestations.sourceType, INCLUSION_SOURCE),
            inArray(
              memberAttestations.sourceId,
              db
                .select({ id: projectVoteContributors.id })
                .from(projectVoteContributors)
                .where(
                  and(
                    eq(projectVoteContributors.voteId, voteId),
                    isNull(projectVoteContributors.revokedAt),
                  ),
                ),
            ),
          ),
        ),
        inArray(memberAttestations.status, ["pending", "submitted", "confirmed"]),
      ),
    )
    .orderBy(desc(memberAttestations.createdAt));
  // The latest live row of each source says where its position is going.
  const latest = new Map<string, (typeof rows)[number]>();
  for (const row of rows) {
    const source = `${row.sourceType}:${row.sourceId}`;
    if (!latest.has(source)) latest.set(source, row);
  }
  const owner = latest.get(`project_vote:${voteId}`);
  if (!owner || owner.action !== "deposit") return null;
  const deposits = [...latest.values()].filter((row) => row.action === "deposit");
  const status = (["pending", "submitted", "confirmed"] as const).find((one) =>
    deposits.some((row) => row.status === one),
  )!;
  return {
    status,
    ...(owner.account ? { account: owner.account } : {}),
    ...(status === "confirmed" && owner.txHash ? { txHash: owner.txHash } : {}),
  };
}

/**
 * Active +1s vouching for each skill, per project. Only skills still on the
 * project count (projects.md, slice 7).
 */
export async function countSkillVouches(
  db: AppDatabase,
  projectIds: string[],
): Promise<Map<string, ProjectSkillVouch[]>> {
  const byProject = new Map<string, ProjectSkillVouch[]>();
  if (projectIds.length === 0) return byProject;
  const rows = await db
    .select({
      projectId: projectVotes.projectId,
      skillId: projectVoteSkills.skillId,
      value: count(),
    })
    .from(projectVoteSkills)
    .innerJoin(projectVotes, eq(projectVoteSkills.voteId, projectVotes.id))
    .innerJoin(
      projectSkills,
      and(
        eq(projectSkills.projectId, projectVotes.projectId),
        eq(projectSkills.skillId, projectVoteSkills.skillId),
      ),
    )
    .where(and(inArray(projectVotes.projectId, projectIds), isNull(projectVotes.revokedAt)))
    .groupBy(projectVotes.projectId, projectVoteSkills.skillId);
  for (const row of rows) {
    const list = byProject.get(row.projectId) ?? [];
    list.push({ skillId: row.skillId, count: row.value });
    byProject.set(row.projectId, list);
  }
  return byProject;
}

/** Skills of the project a vote vouches for (skills removed from it excluded). */
export async function vouchedSkillIds(
  db: Pick<AppDatabase, "select">,
  vote: { id: string; projectId: string },
): Promise<string[]> {
  const rows = await db
    .select({ skillId: projectVoteSkills.skillId })
    .from(projectVoteSkills)
    .innerJoin(
      projectSkills,
      and(
        eq(projectSkills.projectId, vote.projectId),
        eq(projectSkills.skillId, projectVoteSkills.skillId),
      ),
    )
    .where(eq(projectVoteSkills.voteId, vote.id));
  return rows.map((row) => row.skillId).sort();
}

/** Active +1s per project. */
export async function countProjectVotes(
  db: AppDatabase,
  projectIds: string[],
): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  if (projectIds.length === 0) return counts;
  const rows = await db
    .select({ projectId: projectVotes.projectId, value: count() })
    .from(projectVotes)
    .where(and(inArray(projectVotes.projectId, projectIds), isNull(projectVotes.revokedAt)))
    .groupBy(projectVotes.projectId);
  for (const row of rows) counts.set(row.projectId, row.value);
  return counts;
}

/** Active +1s of the project in the current row, for ordering. */
const activeVoteCount = sql<number>`(
  select count(*) from ${projectVotes}
  where ${projectVotes.projectId} = ${projects.id} and ${projectVotes.revokedAt} is null
)`;

/** Projects with owner, skills and +1 count; newest first unless `sort: "top"`. */
export async function loadProjects(
  db: AppDatabase,
  options: {
    where?: SQL;
    limit?: number;
    offset?: number;
    viewerId?: string;
    /** `top`: most active +1s first, ties by newest. */
    sort?: "recent" | "top";
  } = {},
): Promise<Project[]> {
  const rows = await db
    .select({
      project: projects,
      owner: {
        id: users.id,
        fullName: users.fullName,
        email: users.email,
        avatarUrl: users.avatarUrl,
      },
    })
    .from(projects)
    .innerJoin(users, eq(projects.ownerId, users.id))
    .where(and(isNull(projects.deletedAt), options.where))
    .orderBy(
      ...(options.sort === "top" ? [desc(activeVoteCount)] : []),
      desc(projects.createdAt),
      desc(projects.id),
    )
    .limit(options.limit ?? 100)
    .offset(options.offset ?? 0);
  if (rows.length === 0) return [];

  const ids = rows.map((row) => row.project.id);
  const skillsByProject = await loadSkillsByProject(db, ids);

  const votes = await countProjectVotes(db, ids);
  const viewerVoted = new Map<string, string>();
  if (options.viewerId) {
    const own = await db
      .select({ projectId: projectVotes.projectId, id: projectVotes.id })
      .from(projectVotes)
      .where(
        and(
          inArray(projectVotes.projectId, ids),
          eq(projectVotes.voterId, options.viewerId),
          isNull(projectVotes.revokedAt),
        ),
      );
    for (const row of own) viewerVoted.set(row.projectId, row.id);
  }
  const vouches = await countSkillVouches(db, ids);
  const lookingForHelp = await projectsLookingForHelp(db, ids);
  const openSpots = await loadOpenSpotsByProject(db, ids);
  const contributors = await loadContributors(db, ids);
  const repositories = await loadRepositories(db, ids);
  const repoProofs = await loadRepoProofs(db, ids);
  // Only the single-project page needs the viewer's deposit and vouched skills.
  const signatures = new Map<string, ProjectVoteSignature>();
  const viewerSkills = new Map<string, string[]>();
  const viewerMissing = new Map<string, string[]>();
  if (rows.length === 1) {
    for (const [projectId, voteId] of viewerVoted) {
      const signature = await projectVoteSignature(db, voteId);
      if (signature) signatures.set(projectId, signature);
      viewerSkills.set(projectId, await vouchedSkillIds(db, { id: voteId, projectId }));
      const missing = await missingFromVote(db, { id: voteId, projectId });
      viewerMissing.set(
        projectId,
        missing.map((one) => one.userId),
      );
    }
  }

  const team = (projectId: string, confirmed: boolean) =>
    (contributors.get(projectId) ?? [])
      .filter((one) => one.confirmed === confirmed)
      .map(({ person }) => ({ ...person, ...repoProofs.of(projectId, person.id) }));

  return rows.map(({ project, owner }) => ({
    id: project.id,
    title: project.title,
    summary: project.summary,
    ...(project.bodyMarkdown ? { bodyMarkdown: project.bodyMarkdown } : {}),
    ...(project.githubRepoUrl ? { githubRepoUrl: project.githubRepoUrl } : {}),
    ...(repositories.has(project.id) ? { repository: repositories.get(project.id)! } : {}),
    ...repoProofs.of(project.id, project.ownerId),
    ...(project.demoUrl ? { demoUrl: project.demoUrl } : {}),
    ...(project.coverVersion
      ? {
          cover: {
            version: project.coverVersion,
            ...(project.coverAlt ? { alt: project.coverAlt } : {}),
          },
        }
      : {}),
    ...(project.coverRemovedAt && project.ownerId === options.viewerId
      ? { coverRemovedByModeration: true }
      : {}),
    ...(project.readmeImportedAt
      ? { readmeImportedAt: project.readmeImportedAt.toISOString() }
      : {}),
    skills: skillsByProject.get(project.id) ?? [],
    owner: rowToPerson(owner),
    contributors: team(project.id, true),
    newContributors: team(project.id, false),
    voteCount: votes.get(project.id) ?? 0,
    ...(options.viewerId ? { viewerHasVoted: viewerVoted.has(project.id) } : {}),
    ...(signatures.has(project.id) ? { viewerVoteSignature: signatures.get(project.id)! } : {}),
    skillVouches: vouches.get(project.id) ?? [],
    ...(viewerSkills.has(project.id)
      ? { viewerVouchedSkillIds: viewerSkills.get(project.id)! }
      : {}),
    ...(viewerMissing.has(project.id)
      ? { viewerVoteMissingIds: viewerMissing.get(project.id)! }
      : {}),
    ...(projectProof(project) ? { proof: projectProof(project)! } : {}),
    lookingForHelp: lookingForHelp.has(project.id),
    openSpots: openSpots.get(project.id) ?? [],
    createdAt: project.createdAt.toISOString(),
    updatedAt: project.updatedAt.toISOString(),
  }));
}

export async function loadProject(
  db: AppDatabase,
  id: string,
  viewerId?: string,
): Promise<Project | null> {
  const [item] = await loadProjects(db, { where: eq(projects.id, id), limit: 1, viewerId });
  if (!item) return null;
  const own = viewerId ? await findContributor(db, id, viewerId) : null;
  const repoCheck =
    item.githubRepoUrl && viewerId && (viewerId === item.owner.id || own?.status === "accepted") ?
      await loadRepoCheck(db, id, viewerId)
    : null;
  return {
    ...item,
    ...(repoCheck ? { repoCheck } : {}),
    helpRequests: item.lookingForHelp ? await loadProjectCalls(db, id) : [],
    spots: await loadOpenSpots(db, id, viewerId),
    updates: await loadUpdates(db, id),
    ...(own && isLiveInvitation(own) ?
      {
        viewerInvitation: {
          invitedAt: own.invitedAt.toISOString(),
          expiresAt: expiresAt(own).toISOString(),
        },
      }
    : {}),
    ...(own?.status === "accepted" ?
      { viewerContributionSkillIds: await contributorSkillIds(db, own) }
    : {}),
  };
}
