/**
 * Open spots (Docs/product/projects.md, slice 16): the owner says who the
 * project looks for, members apply, and an accepted one joins the team.
 */
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { and, eq, inArray, isNull } from "drizzle-orm";
import type {
  MyProjectApplicationsResponse,
  ProjectResponse,
  ProjectSpotsResponse,
} from "@allaboard/types";
import type { EvaluateModerationFn } from "../agent/moderation.js";
import { isUuid } from "../auth/passkey/config.js";
import type { AppDatabase } from "../db/client.js";
import {
  projectApplications,
  projects,
  projectSpots,
  projectSpotSkills,
  skills,
} from "../db/schema.js";
import {
  getJwtUser,
  resolveAuthenticatedUser,
  type AuthenticatedUser,
} from "../lib/auth-helpers.js";
import { changeProject, Refusal, type Tx } from "../lib/project-change.js";
import {
  closeSpotApplications,
  countLiveSpots,
  countRecentApplications,
  countRecentSpots,
  findSpot,
  isLiveApplication,
  isLiveSpot,
  loadMyApplications,
  loadOwnedSpots,
  loadSpotSkills,
  markAnswersSeen,
  PROJECT_APPLICATIONS_PER_DAY,
  PROJECT_SPOTS_MAX,
  PROJECT_SPOTS_PER_DAY,
} from "../lib/project-spots.js";
import {
  countTakenSeats,
  findContributor,
  isLiveInvitation,
  PROJECT_CONTRIBUTORS_MAX,
} from "../lib/project-team.js";
import { loadProject } from "../lib/projects-query.js";
import {
  answerProjectApplicationBodySchema,
  applyToProjectSpotBodySchema,
  createProjectSpotBodySchema,
  updateProjectSpotBodySchema,
} from "../lib/schemas.js";
import { canSendWith, loadBlockState } from "../services/chat-safety.js";
import { joinTeam } from "../services/project-join.js";
import { contentShouldBeFlagged, moderationContentFromFields } from "../services/profanity.js";

export function registerProjectSpotRoutes(
  app: FastifyInstance,
  db: AppDatabase | null,
  evaluateModeration: EvaluateModerationFn,
) {
  const authenticated = { preHandler: [app.authenticate] };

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
    if (!viewer) void reply.code(401).send({ error: "unauthorized" });
    return viewer;
  }

  /** The project's owner id, or null once the 404 is sent. */
  async function ownerIdOrReply(id: string, reply: FastifyReply): Promise<string | null> {
    const [project] =
      isUuid(id) ?
        await db!
          .select({ ownerId: projects.ownerId })
          .from(projects)
          .where(and(eq(projects.id, id), isNull(projects.deletedAt)))
      : [];
    if (!project) void reply.code(404).send({ error: "project_not_found" });
    return project?.ownerId ?? null;
  }

  /** Only the owner builds the team: not co-contributors, not admins. */
  async function isOwnerOrReply(
    id: string,
    viewer: AuthenticatedUser,
    reply: FastifyReply,
  ): Promise<boolean> {
    const ownerId = await ownerIdOrReply(id, reply);
    if (!ownerId) return false;
    if (ownerId === viewer.id) return true;
    void reply.code(403).send({ error: "forbidden" });
    return false;
  }

  async function isCleanOrReply(
    fields: Array<string | undefined>,
    reply: FastifyReply,
  ): Promise<boolean> {
    const content = moderationContentFromFields(fields);
    if (!content || !(await contentShouldBeFlagged(db!, content, evaluateModeration))) return true;
    void reply.code(422).send({ error: "content_rejected" });
    return false;
  }

  /** Replaces the skills a spot wants. New ones must be active in the catalogue. */
  async function setSpotSkills(tx: Tx, spotId: string, wanted: string[]): Promise<void> {
    const ids = [...new Set(wanted)];
    const held = (await loadSpotSkills(tx, [spotId])).get(spotId) ?? [];
    const added = ids.filter((id) => !held.some((skill) => skill.id === id));
    if (added.length > 0) {
      const known = await tx
        .select({ id: skills.id })
        .from(skills)
        .where(and(inArray(skills.id, added), eq(skills.active, true)));
      if (known.length !== added.length) throw new Refusal(404, "skill_not_found");
    }
    await tx.delete(projectSpotSkills).where(eq(projectSpotSkills.spotId, spotId));
    if (ids.length > 0) {
      await tx.insert(projectSpotSkills).values(ids.map((skillId) => ({ spotId, skillId })));
    }
  }

  /** One more spot open: under 3, with a seat for each, and not too many in a day. */
  async function checkCanOpen(tx: Tx, project: { id: string; ownerId: string }): Promise<void> {
    const open = await countLiveSpots(tx, project.id);
    if (open >= PROJECT_SPOTS_MAX) throw new Refusal(409, "too_many_spots");
    if ((await countTakenSeats(tx, project.id)) + open >= PROJECT_CONTRIBUTORS_MAX) {
      throw new Refusal(409, "team_full");
    }
    if ((await countRecentSpots(tx, project.ownerId)) >= PROJECT_SPOTS_PER_DAY) {
      throw new Refusal(429, "rate_limited");
    }
  }

  const ownedSpots = async (projectId: string): Promise<ProjectSpotsResponse> => ({
    items: await loadOwnedSpots(db!, projectId),
  });

  app.get(
    "/projects/:id/applications",
    authenticated,
    async (request, reply): Promise<ProjectSpotsResponse | void> => {
      const viewer = await viewerOrReply(request, reply);
      if (!viewer) return;
      const { id } = request.params as { id: string };
      if (!(await isOwnerOrReply(id, viewer, reply))) return;
      return ownedSpots(id);
    },
  );

  app.post(
    "/projects/:id/spots",
    authenticated,
    async (request, reply): Promise<ProjectSpotsResponse | void> => {
      const viewer = await viewerOrReply(request, reply);
      if (!viewer) return;
      const { id } = request.params as { id: string };
      if (!(await isOwnerOrReply(id, viewer, reply))) return;
      const parsed = createProjectSpotBodySchema.safeParse(request.body);
      if (!parsed.success) return reply.code(400).send({ error: "invalid_body" });
      const { title, description, skillIds } = parsed.data;
      if (!(await isCleanOrReply([title, description], reply))) return;
      const done = await changeProject(db!, id, reply, async (tx, project) => {
        await checkCanOpen(tx, project);
        const [spot] = await tx
          .insert(projectSpots)
          .values({ projectId: project.id, title, description })
          .returning({ id: projectSpots.id });
        await setSpotSkills(tx, spot!.id, skillIds ?? []);
      });
      if (!done) return;
      void reply.code(201);
      return ownedSpots(id);
    },
  );

  /** Edits a spot, closes it, or opens it again for 30 days. */
  app.patch(
    "/projects/:id/spots/:spotId",
    authenticated,
    async (request, reply): Promise<ProjectSpotsResponse | void> => {
      const viewer = await viewerOrReply(request, reply);
      if (!viewer) return;
      const { id, spotId } = request.params as { id: string; spotId: string };
      if (!(await isOwnerOrReply(id, viewer, reply))) return;
      const parsed = updateProjectSpotBodySchema.safeParse(request.body);
      if (!parsed.success) return reply.code(400).send({ error: "invalid_body" });
      const body = parsed.data;
      if (!("status" in body) && !(await isCleanOrReply([body.title, body.description], reply))) {
        return;
      }
      const done = await changeProject(db!, id, reply, async (tx, project) => {
        const spot = isUuid(spotId) ? await findSpot(tx, project.id, spotId) : null;
        if (!spot) throw new Refusal(404, "spot_not_found");
        if (spot.status === "filled") throw new Refusal(409, "spot_filled");
        const now = new Date();
        const change = (values: Partial<typeof projectSpots.$inferInsert>) =>
          tx
            .update(projectSpots)
            .set({ ...values, updatedAt: now })
            .where(eq(projectSpots.id, spot.id));
        if (!("status" in body)) {
          await change({ title: body.title, description: body.description });
          if (body.skillIds) await setSpotSkills(tx, spot.id, body.skillIds);
        } else if (body.status === "closed") {
          if (spot.status === "closed") return;
          await change({ status: "closed" });
          await closeSpotApplications(tx, spot.id);
        } else if (!isLiveSpot(spot)) {
          await checkCanOpen(tx, project);
          await change({ status: "open", openedAt: now });
        }
      });
      if (!done) return;
      return ownedSpots(id);
    },
  );

  /** Applies, or applies again after withdrawing. Returns the project with the viewer's state. */
  app.put(
    "/projects/:id/spots/:spotId/application",
    authenticated,
    async (request, reply): Promise<ProjectResponse | void> => {
      const viewer = await viewerOrReply(request, reply);
      if (!viewer) return;
      const { id, spotId } = request.params as { id: string; spotId: string };
      const ownerId = await ownerIdOrReply(id, reply);
      if (!ownerId) return;
      if (ownerId === viewer.id) return reply.code(400).send({ error: "own_project" });
      const parsed = applyToProjectSpotBodySchema.safeParse(request.body);
      if (!parsed.success) return reply.code(400).send({ error: "invalid_body" });
      const { message } = parsed.data;
      if (!canSendWith(await loadBlockState(db!, viewer.id, ownerId))) {
        return reply.code(403).send({ error: "blocked" });
      }
      if (!(await isCleanOrReply([message], reply))) return;
      const done = await changeProject(db!, id, reply, async (tx, project) => {
        const spot = isUuid(spotId) ? await findSpot(tx, project.id, spotId) : null;
        if (!spot) throw new Refusal(404, "spot_not_found");
        const member = await findContributor(tx, project.id, viewer.id);
        if (member?.status === "accepted") throw new Refusal(409, "already_contributor");
        if (member && isLiveInvitation(member)) throw new Refusal(409, "already_invited");
        const [before] = await tx
          .select()
          .from(projectApplications)
          .where(
            and(
              eq(projectApplications.spotId, spot.id),
              eq(projectApplications.applicantId, viewer.id),
            ),
          );
        if (before?.status === "declined") throw new Refusal(409, "application_declined");
        if (before && isLiveApplication(before)) throw new Refusal(409, "already_applied");
        // A full team hides its spots.
        if (
          !isLiveSpot(spot) ||
          (await countTakenSeats(tx, project.id)) >= PROJECT_CONTRIBUTORS_MAX
        ) {
          throw new Refusal(409, "spot_not_open");
        }
        if ((await countRecentApplications(tx, viewer.id)) >= PROJECT_APPLICATIONS_PER_DAY) {
          throw new Refusal(429, "rate_limited");
        }
        const application = {
          message,
          status: "pending" as const,
          appliedAt: new Date(),
          answeredAt: null,
          seenAt: null,
        };
        await tx
          .insert(projectApplications)
          .values({ spotId: spot.id, applicantId: viewer.id, ...application })
          .onConflictDoUpdate({
            target: [projectApplications.spotId, projectApplications.applicantId],
            set: application,
          });
      });
      if (!done) return;
      return { item: (await loadProject(db!, id, viewer.id))! };
    },
  );

  app.delete(
    "/projects/:id/spots/:spotId/application",
    authenticated,
    async (request, reply) => {
      const viewer = await viewerOrReply(request, reply);
      if (!viewer) return;
      const { id, spotId } = request.params as { id: string; spotId: string };
      const done = await changeProject(db!, id, reply, async (tx, project) => {
        const spot = isUuid(spotId) ? await findSpot(tx, project.id, spotId) : null;
        const withdrawn =
          spot ?
            await tx
              .update(projectApplications)
              .set({ status: "withdrawn", message: null })
              .where(
                and(
                  eq(projectApplications.spotId, spot.id),
                  eq(projectApplications.applicantId, viewer.id),
                  eq(projectApplications.status, "pending"),
                ),
              )
              .returning({ id: projectApplications.id })
          : [];
        if (withdrawn.length === 0) throw new Refusal(404, "application_not_found");
      });
      if (!done) return;
      return reply.code(204).send();
    },
  );

  /** The owner's answer. Accepting fills the spot and adds the member to the team. */
  app.patch(
    "/projects/:id/applications/:applicationId",
    authenticated,
    async (request, reply): Promise<ProjectSpotsResponse | void> => {
      const viewer = await viewerOrReply(request, reply);
      if (!viewer) return;
      const { id, applicationId } = request.params as { id: string; applicationId: string };
      if (!(await isOwnerOrReply(id, viewer, reply))) return;
      const parsed = answerProjectApplicationBodySchema.safeParse(request.body);
      if (!parsed.success) return reply.code(400).send({ error: "invalid_body" });
      const { status } = parsed.data;
      const done = await changeProject(db!, id, reply, async (tx, project) => {
        const [row] =
          isUuid(applicationId) ?
            await tx
              .select({ application: projectApplications, spot: projectSpots })
              .from(projectApplications)
              .innerJoin(projectSpots, eq(projectApplications.spotId, projectSpots.id))
              .where(
                and(
                  eq(projectApplications.id, applicationId),
                  eq(projectSpots.projectId, project.id),
                ),
              )
          : [];
        if (!row) throw new Refusal(404, "application_not_found");
        const { application, spot } = row;
        // Older than 30 days: nobody joins because of something they wrote months ago.
        if (!isLiveApplication(application)) throw new Refusal(409, "application_not_pending");
        const now = new Date();
        const accepted = status === "accepted";
        if (accepted) {
          const invited = await findContributor(tx, project.id, application.applicantId);
          // Their own invitation already holds a seat.
          const held = invited && isLiveInvitation(invited) ? 1 : 0;
          const taken = (await countTakenSeats(tx, project.id)) - held;
          if (taken >= PROJECT_CONTRIBUTORS_MAX) throw new Refusal(409, "team_full");
        }
        await tx
          .update(projectApplications)
          .set({ status, answeredAt: now, ...(accepted ? {} : { message: null }) })
          .where(eq(projectApplications.id, application.id));
        if (!accepted) return;
        await tx
          .update(projectSpots)
          .set({ status: "filled", updatedAt: now })
          .where(eq(projectSpots.id, spot.id));
        await closeSpotApplications(tx, spot.id);
        const wanted = (await loadSpotSkills(tx, [spot.id])).get(spot.id) ?? [];
        await joinTeam(tx, project, application.applicantId, {
          through: "spot",
          skillIds: wanted.map((skill) => skill.id),
        });
      });
      if (!done) return;
      return ownedSpots(id);
    },
  );

  app.get(
    "/me/project-applications",
    authenticated,
    async (request, reply): Promise<MyProjectApplicationsResponse | void> => {
      const viewer = await viewerOrReply(request, reply);
      if (!viewer) return;
      return { items: await loadMyApplications(db!, viewer.id) };
    },
  );

  app.post("/me/project-applications/seen", authenticated, async (request, reply) => {
    const viewer = await viewerOrReply(request, reply);
    if (!viewer) return;
    await markAnswersSeen(db!, viewer.id);
    return reply.code(204).send();
  });
}
