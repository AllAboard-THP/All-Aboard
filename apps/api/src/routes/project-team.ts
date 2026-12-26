/**
 * Co-contributors of a project (Docs/product/projects.md, slice 9): the owner
 * invites, the member accepts or declines, and can leave at any time.
 */
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { and, eq, isNull } from "drizzle-orm";
import type {
  ProjectInvitationsResponse,
  ProjectResponse,
  ProjectTeamResponse,
} from "@allaboard/types";
import { isUuid } from "../auth/passkey/config.js";
import type { AppDatabase } from "../db/client.js";
import { projectContributors, projects, projectVotes } from "../db/schema.js";
import {
  getJwtUser,
  resolveAuthenticatedUser,
  type AuthenticatedUser,
} from "../lib/auth-helpers.js";
import { loadProject, type ProjectRow } from "../lib/projects-query.js";
import { openContributorPositions } from "../intuition/project-team-positions.js";
import { areProjectSkills } from "../lib/project-skills.js";
import { setContributorSkills } from "../lib/project-team-votes.js";
import {
  countRecentInvitations,
  countTakenSeats,
  endContribution,
  findContributor,
  isLiveInvitation,
  loadInvitations,
  loadTeam,
  mustWaitForInvitation,
  PROJECT_CONTRIBUTORS_MAX,
  PROJECT_INVITATIONS_PER_DAY,
} from "../lib/project-team.js";
import { inviteContributorBodySchema, updateMyContributionBodySchema } from "../lib/schemas.js";
import { canSendWith, loadBlockState } from "../services/chat-safety.js";
import { queueNewContributor } from "../services/project-repo-check.js";
import { loadUserById } from "../services/user-profile.js";
import { withdrawVote } from "./projects.js";

type Tx = Parameters<Parameters<AppDatabase["transaction"]>[0]>[0];

/** Ends the transaction with an API error. */
class Refusal extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(code);
  }
}

export function registerProjectTeamRoutes(app: FastifyInstance, db: AppDatabase | null) {
  async function viewerOrReply(
    request: FastifyRequest,
    reply: FastifyReply,
  ): Promise<AuthenticatedUser | null> {
    if (!db) {
      void reply.code(503).send({ error: "database_unavailable" });
      return null;
    }
    const jwtUser = getJwtUser(request);
    const viewer = await resolveAuthenticatedUser(db, jwtUser.sub, jwtUser.role);
    if (!viewer) {
      void reply.code(401).send({ error: "unauthorized" });
      return null;
    }
    return viewer;
  }

  /**
   * Runs a change of team on a locked project row, so that seats, answers and
   * +1s (`PUT /projects/:id/vote`) are decided one after the other. False when
   * the change was refused, with the reply already sent.
   */
  async function changeTeam(
    projectId: string,
    reply: FastifyReply,
    change: (tx: Tx, project: ProjectRow) => Promise<void>,
  ): Promise<boolean> {
    try {
      await db!.transaction(async (tx) => {
        const [project] =
          isUuid(projectId) ?
            await tx
              .select()
              .from(projects)
              .where(and(eq(projects.id, projectId), isNull(projects.deletedAt)))
              .for("update")
          : [];
        if (!project) throw new Refusal(404, "project_not_found");
        await change(tx, project);
      });
      return true;
    } catch (error) {
      if (!(error instanceof Refusal)) throw error;
      void reply.code(error.status).send({ error: error.code });
      return false;
    }
  }

  /** The project, or null once the 404 is sent. */
  async function projectOrReply(id: string, reply: FastifyReply) {
    const [project] =
      isUuid(id) ?
        await db!
          .select({ id: projects.id, ownerId: projects.ownerId })
          .from(projects)
          .where(and(eq(projects.id, id), isNull(projects.deletedAt)))
          .limit(1)
      : [];
    if (!project) {
      void reply.code(404).send({ error: "project_not_found" });
      return null;
    }
    return project;
  }

  async function teamResponse(projectId: string): Promise<ProjectTeamResponse> {
    const [items, taken] = await Promise.all([
      loadTeam(db!, projectId),
      countTakenSeats(db!, projectId),
    ]);
    return { items, seats: { taken, max: PROJECT_CONTRIBUTORS_MAX } };
  }

  app.get(
    "/projects/:id/contributors",
    { preHandler: [app.authenticate] },
    async (request, reply): Promise<ProjectTeamResponse | void> => {
      const viewer = await viewerOrReply(request, reply);
      if (!viewer) return;
      const { id } = request.params as { id: string };
      const project = await projectOrReply(id, reply);
      if (!project) return;
      if (project.ownerId !== viewer.id && viewer.role !== "admin") {
        return reply.code(403).send({ error: "forbidden" });
      }
      return teamResponse(project.id);
    },
  );

  /** Owner only: an admin moderates, and does not build teams. */
  app.post(
    "/projects/:id/contributors",
    { preHandler: [app.authenticate] },
    async (request, reply): Promise<ProjectTeamResponse | void> => {
      const viewer = await viewerOrReply(request, reply);
      if (!viewer) return;
      const { id } = request.params as { id: string };
      const target = await projectOrReply(id, reply);
      if (!target) return;
      if (target.ownerId !== viewer.id) {
        return reply.code(403).send({ error: "forbidden" });
      }
      const parsed = inviteContributorBodySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: "invalid_body" });
      }
      const { userId } = parsed.data;
      if (userId === viewer.id) {
        return reply.code(400).send({ error: "self_invite" });
      }
      if (!(await loadUserById(db!, userId))) {
        return reply.code(404).send({ error: "user_not_found" });
      }
      if (!canSendWith(await loadBlockState(db!, viewer.id, userId))) {
        return reply.code(403).send({ error: "blocked" });
      }
      const done = await changeTeam(id, reply, async (tx, project) => {
        const row = await findContributor(tx, project.id, userId);
        if (row?.status === "accepted") throw new Refusal(409, "already_contributor");
        if (row && isLiveInvitation(row)) throw new Refusal(409, "already_invited");
        if (row && mustWaitForInvitation(row)) throw new Refusal(409, "invitation_declined");
        if ((await countTakenSeats(tx, project.id)) >= PROJECT_CONTRIBUTORS_MAX) {
          throw new Refusal(409, "team_full");
        }
        if ((await countRecentInvitations(tx, viewer.id)) >= PROJECT_INVITATIONS_PER_DAY) {
          throw new Refusal(429, "rate_limited");
        }
        const now = new Date();
        const invitation = {
          status: "pending" as const,
          invitedAt: now,
          statusChangedAt: null,
          updatedAt: now,
        };
        await tx
          .insert(projectContributors)
          .values({ projectId: project.id, userId, ...invitation })
          .onConflictDoUpdate({
            target: [projectContributors.projectId, projectContributors.userId],
            set: invitation,
          });
      });
      if (!done) return;
      void reply.code(201);
      return teamResponse(id);
    },
  );

  /** The member's own answer, their skills on the project, or their departure. */
  app.patch(
    "/projects/:id/contributors/me",
    { preHandler: [app.authenticate] },
    async (request, reply): Promise<ProjectResponse | void> => {
      const viewer = await viewerOrReply(request, reply);
      if (!viewer) return;
      const { id } = request.params as { id: string };
      const parsed = updateMyContributionBodySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: "invalid_body" });
      }
      const { status } = parsed.data;
      const skillIds = parsed.data.skillIds && [...new Set(parsed.data.skillIds)];
      const done = await changeTeam(id, reply, async (tx, project) => {
        const row = await findContributor(tx, project.id, viewer.id);
        if (skillIds && !(await areProjectSkills(tx, project.id, skillIds))) {
          throw new Refusal(400, "skill_not_on_project");
        }
        if (!status || row?.status === status) {
          // Skills alone, or the same answer sent twice, which changes nothing else.
          if (!status && row?.status !== "accepted") throw new Refusal(409, "not_contributor");
          if (skillIds) await setContributorSkills(tx, row!.id, skillIds);
          return;
        }
        if (status === "left") {
          if (row?.status !== "accepted") throw new Refusal(409, "not_contributor");
          await endContribution(tx, row, "left");
          return;
        }
        if (!row || !isLiveInvitation(row)) throw new Refusal(409, "invitation_not_pending");
        const now = new Date();
        await tx
          .update(projectContributors)
          .set({ status, statusChangedAt: now, updatedAt: now })
          .where(eq(projectContributors.id, row.id));
        if (status !== "accepted") return;
        if (skillIds) await setContributorSkills(tx, row.id, skillIds);
        // A team member cannot +1 their project. No daily limit on this withdrawal.
        const [vote] = await tx
          .select()
          .from(projectVotes)
          .where(
            and(
              eq(projectVotes.projectId, project.id),
              eq(projectVotes.voterId, viewer.id),
              isNull(projectVotes.revokedAt),
            ),
          )
          .limit(1);
        if (vote) await withdrawVote(tx, project, vote);
        // Back on the team: the +1s that still include them get their deposit again
        // (slice 11). Nothing on-chain for someone who joins for the first time.
        await openContributorPositions(tx, row.id);
        await queueNewContributor(tx, project.id, viewer.id);
      });
      if (!done) return;
      const item = await loadProject(db!, id, viewer.id);
      if (!item) {
        return reply.code(404).send({ error: "project_not_found" });
      }
      return { item };
    },
  );

  /** Cancels an invitation, or removes a co-contributor. */
  app.delete(
    "/projects/:id/contributors/:userId",
    { preHandler: [app.authenticate] },
    async (request, reply) => {
      const viewer = await viewerOrReply(request, reply);
      if (!viewer) return;
      const { id, userId } = request.params as { id: string; userId: string };
      const done = await changeTeam(id, reply, async (tx, project) => {
        if (project.ownerId !== viewer.id && viewer.role !== "admin") {
          throw new Refusal(403, "forbidden");
        }
        const row = isUuid(userId) ? await findContributor(tx, project.id, userId) : null;
        if (row?.status === "accepted") {
          await endContribution(tx, row, "removed");
        } else if (row?.status === "pending") {
          const now = new Date();
          await tx
            .update(projectContributors)
            .set({ status: "cancelled", statusChangedAt: now, updatedAt: now })
            .where(eq(projectContributors.id, row.id));
        } else {
          throw new Refusal(404, "contributor_not_found");
        }
      });
      if (!done) return;
      return reply.code(204).send();
    },
  );

  app.get(
    "/me/project-invitations",
    { preHandler: [app.authenticate] },
    async (request, reply): Promise<ProjectInvitationsResponse | void> => {
      const viewer = await viewerOrReply(request, reply);
      if (!viewer) return;
      return { items: await loadInvitations(db!, viewer.id) };
    },
  );
}
