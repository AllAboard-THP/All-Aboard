/**
 * Co-contributors of a project (Docs/product/projects.md, slice 9). The team is
 * the owner and the members who accepted. Expiry is computed on read: no job.
 */
import { and, asc, count, desc, eq, gt, inArray, isNotNull, isNull, ne, or, sql } from "drizzle-orm";
import type {
  ProjectContributor,
  ProjectInvitation,
  ProjectTeamMember,
} from "@allaboard/types";
import type { AppDatabase } from "../db/client.js";
import {
  helpRequests,
  projectApplications,
  projectContributors,
  projectRepoProofs,
  projects,
  projectSpots,
  projectVotes,
  users,
} from "../db/schema.js";
import { cancelContributorDeposits } from "../intuition/unsigned-deposits.js";
import { rowToPerson } from "./missions-query.js";
import { projectProof } from "./project-proof.js";
import { loadSkillsByProject } from "./project-skills.js";

/** Co-contributors per project, the owner not included. */
export const PROJECT_CONTRIBUTORS_MAX = 5;
/** Invitations one owner can send in a rolling 24 hours, all projects together. */
export const PROJECT_INVITATIONS_PER_DAY = 10;
/** Days before an unanswered invitation expires. */
export const PROJECT_INVITATION_DAYS = 30;
/** Days before someone who declined or left can be invited to the project again. */
export const PROJECT_REINVITE_DAYS = 30;

const DAY_MS = 24 * 60 * 60 * 1000;

export type ProjectContributorRow = typeof projectContributors.$inferSelect;
type Reader = Pick<AppDatabase, "select">;
type Writer = Pick<AppDatabase, "select" | "update">;

/** An invitation still waiting for an answer. */
export const liveInvitation = and(
  eq(projectContributors.status, "pending"),
  sql`${projectContributors.invitedAt} > now() - make_interval(days => ${PROJECT_INVITATION_DAYS})`,
)!;

export function expiresAt(row: { invitedAt: Date }): Date {
  return new Date(row.invitedAt.getTime() + PROJECT_INVITATION_DAYS * DAY_MS);
}

export function isLiveInvitation(row: ProjectContributorRow, now = new Date()): boolean {
  return row.status === "pending" && expiresAt(row) > now;
}

/** Declined or left less than 30 days ago: not to be invited again yet. */
export function mustWaitForInvitation(row: ProjectContributorRow, now = new Date()): boolean {
  return (
    (row.status === "declined" || row.status === "left") &&
    row.statusChangedAt !== null &&
    row.statusChangedAt.getTime() + PROJECT_REINVITE_DAYS * DAY_MS > now.getTime()
  );
}

export async function findContributor(
  db: Reader,
  projectId: string,
  userId: string,
): Promise<ProjectContributorRow | null> {
  const [row] = await db
    .select()
    .from(projectContributors)
    .where(
      and(eq(projectContributors.projectId, projectId), eq(projectContributors.userId, userId)),
    )
    .limit(1);
  return row ?? null;
}

export async function isProjectContributor(
  db: Reader,
  projectId: string,
  userId: string,
): Promise<boolean> {
  return (await findContributor(db, projectId, userId))?.status === "accepted";
}

/** Projects the member contributes to, for a `where` on `projects.id`. */
export function contributedProjectIds(
  db: Reader,
  userId: string,
  /** Leaves out those they joined through a spot and wait to be credited for (slice 16). */
  options: { confirmed?: boolean } = {},
) {
  return db
    .select({ id: projectContributors.projectId })
    .from(projectContributors)
    .where(
      and(
        eq(projectContributors.userId, userId),
        eq(projectContributors.status, "accepted"),
        options.confirmed ? isNotNull(projectContributors.confirmedAt) : undefined,
      ),
    );
}

/** A seat taken: a co-contributor, or an invitation waiting for an answer. */
export const takenSeat = or(eq(projectContributors.status, "accepted"), liveInvitation)!;

export async function countTakenSeats(db: Reader, projectId: string): Promise<number> {
  const [row] = await db
    .select({ value: count() })
    .from(projectContributors)
    .where(and(eq(projectContributors.projectId, projectId), takenSeat));
  return row?.value ?? 0;
}

/** Invitations the owner sent in the last 24 hours, deleted projects included. */
export async function countRecentInvitations(db: Reader, ownerId: string): Promise<number> {
  const [row] = await db
    .select({ value: count() })
    .from(projectContributors)
    .innerJoin(projects, eq(projectContributors.projectId, projects.id))
    .where(
      and(
        eq(projects.ownerId, ownerId),
        gt(projectContributors.invitedAt, new Date(Date.now() - DAY_MS)),
        // Joined through a spot: they asked, the owner did not invite.
        or(ne(projectContributors.status, "accepted"), isNotNull(projectContributors.confirmedAt)),
      ),
    );
  return row?.value ?? 0;
}

const person = {
  id: users.id,
  fullName: users.fullName,
  email: users.email,
  avatarUrl: users.avatarUrl,
};

/**
 * Accepted co-contributors per project, in the order they joined, with their
 * claim. `confirmed: false`: joined through a spot, no credit yet (slice 16).
 */
export async function loadContributors(
  db: Reader,
  projectIds: string[],
): Promise<Map<string, { person: ProjectContributor; confirmed: boolean }[]>> {
  const byProject = new Map<string, { person: ProjectContributor; confirmed: boolean }[]>();
  if (projectIds.length === 0) return byProject;
  const rows = await db
    .select({ contributor: projectContributors, person })
    .from(projectContributors)
    .innerJoin(users, eq(projectContributors.userId, users.id))
    .where(
      and(
        inArray(projectContributors.projectId, projectIds),
        eq(projectContributors.status, "accepted"),
      ),
    )
    .orderBy(asc(projectContributors.statusChangedAt), asc(projectContributors.id));
  for (const { contributor, person: member } of rows) {
    const list = byProject.get(contributor.projectId) ?? [];
    const proof = projectProof(contributor);
    list.push({
      person: { ...rowToPerson(member), ...(proof ? { proof } : {}) },
      confirmed: contributor.confirmedAt !== null,
    });
    byProject.set(contributor.projectId, list);
  }
  return byProject;
}

/**
 * Team page: co-contributors, invitations, and who declined or left while they
 * cannot be invited again. The owner's own cancellations are left out.
 */
export async function loadTeam(db: Reader, projectId: string): Promise<ProjectTeamMember[]> {
  const rows = await db
    .select({ row: projectContributors, person })
    .from(projectContributors)
    .innerJoin(users, eq(projectContributors.userId, users.id))
    .where(
      and(
        eq(projectContributors.projectId, projectId),
        inArray(projectContributors.status, ["accepted", "pending", "declined", "left"]),
      ),
    )
    .orderBy(asc(projectContributors.invitedAt), asc(projectContributors.id));
  const now = new Date();
  return rows.flatMap(({ row, person: member }): ProjectTeamMember[] => {
    const base = { person: rowToPerson(member), invitedAt: row.invitedAt.toISOString() };
    if (row.status === "accepted") {
      return [{ ...base, status: "accepted", confirmed: row.confirmedAt !== null }];
    }
    if (row.status === "pending") {
      return [{ ...base, status: isLiveInvitation(row, now) ? "pending" : "expired" }];
    }
    if (!mustWaitForInvitation(row, now)) return [];
    return [{ ...base, status: row.status === "left" ? "left" : "declined" }];
  });
}

/** Invitations of a member waiting for an answer, newest first. */
export async function loadInvitations(db: Reader, userId: string): Promise<ProjectInvitation[]> {
  const rows = await db
    .select({
      invitedAt: projectContributors.invitedAt,
      project: { id: projects.id, title: projects.title, summary: projects.summary },
      owner: person,
      voteId: projectVotes.id,
    })
    .from(projectContributors)
    .innerJoin(projects, eq(projectContributors.projectId, projects.id))
    .innerJoin(users, eq(projects.ownerId, users.id))
    .leftJoin(
      projectVotes,
      and(
        eq(projectVotes.projectId, projects.id),
        eq(projectVotes.voterId, userId),
        isNull(projectVotes.revokedAt),
      ),
    )
    .where(
      and(eq(projectContributors.userId, userId), liveInvitation, isNull(projects.deletedAt)),
    )
    .orderBy(desc(projectContributors.invitedAt), asc(projectContributors.id));
  const skillsByProject = await loadSkillsByProject(
    db,
    rows.map((row) => row.project.id),
  );
  return rows.map((row) => ({
    project: { ...row.project, skills: skillsByProject.get(row.project.id) ?? [] },
    owner: rowToPerson(row.owner),
    invitedAt: row.invitedAt.toISOString(),
    expiresAt: expiresAt(row).toISOString(),
    viewerHasVoted: row.voteId !== null,
  }));
}

export async function countInvitations(db: Reader, userId: string): Promise<number> {
  const [row] = await db
    .select({ value: count() })
    .from(projectContributors)
    .innerJoin(projects, eq(projectContributors.projectId, projects.id))
    .where(
      and(eq(projectContributors.userId, userId), liveInvitation, isNull(projects.deletedAt)),
    );
  return row?.value ?? 0;
}

/**
 * Someone leaves the team: their help requests become ordinary ones, so the
 * project does not keep a call its owner cannot close, and their proof with the
 * repository goes (slice 15).
 */
export async function endContribution(
  tx: Writer & Pick<AppDatabase, "delete">,
  row: ProjectContributorRow,
  status: "left" | "removed",
): Promise<void> {
  const now = new Date();
  await tx
    .update(projectContributors)
    .set({ status, statusChangedAt: now, updatedAt: now })
    .where(eq(projectContributors.id, row.id));
  await tx
    .update(helpRequests)
    .set({ projectId: null })
    .where(
      and(eq(helpRequests.projectId, row.projectId), eq(helpRequests.authorId, row.userId)),
    );
  await tx
    .delete(projectRepoProofs)
    .where(
      and(
        eq(projectRepoProofs.projectId, row.projectId),
        eq(projectRepoProofs.userId, row.userId),
      ),
    );
  // What they wrote to join was between the owner and a team member.
  await tx
    .update(projectApplications)
    .set({ message: null })
    .where(
      and(
        eq(projectApplications.applicantId, row.userId),
        eq(projectApplications.status, "accepted"),
        inArray(
          projectApplications.spotId,
          tx
            .select({ id: projectSpots.id })
            .from(projectSpots)
            .where(eq(projectSpots.projectId, row.projectId)),
        ),
      ),
    );
  // Their claim and the deposits already signed stay on-chain as history (slice 11).
  await cancelContributorDeposits(tx, row.id);
}

/** A block cancels the invitations between the two members, whoever owns the project. */
export async function cancelInvitationsBetween(
  tx: Writer,
  firstId: string,
  secondId: string,
): Promise<void> {
  const now = new Date();
  const ownedBy = (ownerId: string) =>
    tx.select({ id: projects.id }).from(projects).where(eq(projects.ownerId, ownerId));
  await tx
    .update(projectContributors)
    .set({ status: "cancelled", statusChangedAt: now, updatedAt: now })
    .where(
      and(
        eq(projectContributors.status, "pending"),
        or(
          and(
            eq(projectContributors.userId, secondId),
            inArray(projectContributors.projectId, ownedBy(firstId)),
          ),
          and(
            eq(projectContributors.userId, firstId),
            inArray(projectContributors.projectId, ownedBy(secondId)),
          ),
        ),
      ),
    );
}
