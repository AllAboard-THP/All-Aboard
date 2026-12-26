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
import { projectContributors, projects } from "../db/schema.js";
import {
  getJwtUser,
  resolveAuthenticatedUser,
  type AuthenticatedUser,
} from "../lib/auth-helpers.js";
import { loadProject } from "../lib/projects-query.js";
import { changeProject, Refusal } from "../lib/project-change.js";
import { areProjectSkills } from "../lib/project-skills.js";
import { loadJoinMessages } from "../lib/project-spots.js";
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
import { loadRepoProofs } from "../lib/repo-proofs.js";
import {
  confirmContributorBodySchema,
  inviteContributorBodySchema,
  updateMyContributionBodySchema,
} from "../lib/schemas.js";
import { canSendWith, loadBlockState } from "../services/chat-safety.js";
import { joinTeam } from "../services/project-join.js";
import { loadUserById } from "../services/user-profile.js";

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

  async function teamResponse(
    projectId: string,
    /** What members wrote to join is for the owner alone, not for admins. */
    forOwner: boolean,
  ): Promise<ProjectTeamResponse> {
    const [items, taken, proofs, messages] = await Promise.all([
      loadTeam(db!, projectId),
      countTakenSeats(db!, projectId),
      loadRepoProofs(db!, [projectId]),
      forOwner ? loadJoinMessages(db!, projectId) : null,
    ]);
    return {
      items: items.map((item) => {
        if (item.status !== "accepted") return item;
        const application = messages?.get(item.person.id);
        return {
          ...item,
          ...proofs.of(projectId, item.person.id),
          ...(application ? { application } : {}),
        };
      }),
      seats: { taken, max: PROJECT_CONTRIBUTORS_MAX },
    };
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
      return teamResponse(project.id, project.ownerId === viewer.id);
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
      const done = await changeProject(db!, id, reply, async (tx, project) => {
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
      return teamResponse(id, true);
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
      const done = await changeProject(db!, id, reply, async (tx, project) => {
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
        if (status === "accepted") {
          await joinTeam(tx, project, viewer.id, { through: "invitation", skillIds });
          return;
        }
        const now = new Date();
        await tx
          .update(projectContributors)
          .set({ status, statusChangedAt: now, updatedAt: now })
          .where(eq(projectContributors.id, row.id));
      });
      if (!done) return;
      const item = await loadProject(db!, id, viewer.id);
      if (!item) {
        return reply.code(404).send({ error: "project_not_found" });
      }
      return { item };
    },
  );

  /**
   * "Has contributed" (slice 16): from now on, +1s include them. Those already
   * given do not, like for anyone who joins later. It cannot be undone.
   */
  app.patch(
    "/projects/:id/contributors/:userId",
    { preHandler: [app.authenticate] },
    async (request, reply): Promise<ProjectTeamResponse | void> => {
      const viewer = await viewerOrReply(request, reply);
      if (!viewer) return;
      const { id, userId } = request.params as { id: string; userId: string };
      const parsed = confirmContributorBodySchema.safeParse(request.body);
      const done = await changeProject(db!, id, reply, async (tx, project) => {
        if (project.ownerId !== viewer.id) throw new Refusal(403, "forbidden");
        if (!parsed.success) throw new Refusal(400, "invalid_body");
        const row = isUuid(userId) ? await findContributor(tx, project.id, userId) : null;
        if (row?.status !== "accepted") throw new Refusal(404, "contributor_not_found");
        if (row.confirmedAt) return;
        const now = new Date();
        await tx
          .update(projectContributors)
          .set({ confirmedAt: now, updatedAt: now })
          .where(eq(projectContributors.id, row.id));
      });
      if (!done) return;
      return teamResponse(id, true);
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
      const done = await changeProject(db!, id, reply, async (tx, project) => {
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
