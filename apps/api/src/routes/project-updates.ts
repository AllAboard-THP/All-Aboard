/**
 * Updates from the team (Docs/product/projects.md, slice 19): the owner and the
 * confirmed co-contributors say how the project is going.
 */
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { and, eq, isNull } from "drizzle-orm";
import type { ProjectResponse } from "@allaboard/types";
import type { EvaluateModerationFn } from "../agent/moderation.js";
import { isUuid } from "../auth/passkey/config.js";
import type { AppDatabase } from "../db/client.js";
import { projects, projectUpdates } from "../db/schema.js";
import {
  getJwtUser,
  resolveAuthenticatedUser,
  type AuthenticatedUser,
} from "../lib/auth-helpers.js";
import { changeProject, Refusal, type Tx } from "../lib/project-change.js";
import {
  countRecentUpdates,
  findUpdate,
  PROJECT_UPDATES_PER_DAY,
  writesUpdates,
  type ProjectUpdateRow,
} from "../lib/project-updates.js";
import { loadProject } from "../lib/projects-query.js";
import { projectUpdateBodySchema } from "../lib/schemas.js";
import { contentShouldBeFlagged } from "../services/profanity.js";

export function registerProjectUpdateRoutes(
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

  /** Before the text is read or moderated: is the viewer one of those who write here? */
  async function writerOrReply(
    id: string,
    viewer: AuthenticatedUser,
    reply: FastifyReply,
  ): Promise<boolean> {
    const [project] =
      isUuid(id) ?
        await db!
          .select({ id: projects.id, ownerId: projects.ownerId })
          .from(projects)
          .where(and(eq(projects.id, id), isNull(projects.deletedAt)))
      : [];
    if (!project) {
      void reply.code(404).send({ error: "project_not_found" });
      return false;
    }
    if (await writesUpdates(db!, project, viewer.id)) return true;
    void reply.code(403).send({ error: "forbidden" });
    return false;
  }

  /** The text of the request, once valid and accepted by the moderation. */
  async function textOrReply(request: FastifyRequest, reply: FastifyReply): Promise<string | null> {
    const parsed = projectUpdateBodySchema.safeParse(request.body);
    if (!parsed.success) {
      void reply.code(400).send({ error: "invalid_body" });
      return null;
    }
    const { body } = parsed.data;
    if (await contentShouldBeFlagged(db!, body, evaluateModeration)) {
      void reply.code(422).send({ error: "content_rejected" });
      return null;
    }
    return body;
  }

  async function updateOrRefuse(
    tx: Tx,
    projectId: string,
    updateId: string,
  ): Promise<ProjectUpdateRow> {
    const update = isUuid(updateId) ? await findUpdate(tx, projectId, updateId) : null;
    if (!update) throw new Refusal(404, "update_not_found");
    return update;
  }

  app.post(
    "/projects/:id/updates",
    authenticated,
    async (request, reply): Promise<ProjectResponse | void> => {
      const viewer = await viewerOrReply(request, reply);
      if (!viewer) return;
      const { id } = request.params as { id: string };
      if (!(await writerOrReply(id, viewer, reply))) return;
      const body = await textOrReply(request, reply);
      if (!body) return;
      const done = await changeProject(db!, id, reply, async (tx, project) => {
        // Removed from the team in the meantime.
        if (!(await writesUpdates(tx, project, viewer.id))) throw new Refusal(403, "forbidden");
        if ((await countRecentUpdates(tx, viewer.id)) >= PROJECT_UPDATES_PER_DAY) {
          throw new Refusal(429, "rate_limited");
        }
        await tx.insert(projectUpdates).values({ projectId: project.id, authorId: viewer.id, body });
      });
      if (!done) return;
      void reply.code(201);
      return { item: (await loadProject(db!, id, viewer.id))! };
    },
  );

  /** The author corrects their text. Its date does not change. */
  app.patch(
    "/projects/:id/updates/:updateId",
    authenticated,
    async (request, reply): Promise<ProjectResponse | void> => {
      const viewer = await viewerOrReply(request, reply);
      if (!viewer) return;
      const { id, updateId } = request.params as { id: string; updateId: string };
      if (!(await writerOrReply(id, viewer, reply))) return;
      const body = await textOrReply(request, reply);
      if (!body) return;
      const done = await changeProject(db!, id, reply, async (tx, project) => {
        const update = await updateOrRefuse(tx, project.id, updateId);
        if (update.authorId !== viewer.id || !(await writesUpdates(tx, project, viewer.id))) {
          throw new Refusal(403, "forbidden");
        }
        if (update.body === body) return;
        await tx
          .update(projectUpdates)
          .set({ body, editedAt: new Date() })
          .where(eq(projectUpdates.id, update.id));
      });
      if (!done) return;
      return { item: (await loadProject(db!, id, viewer.id))! };
    },
  );

  /** Its author, even once off the team, the owner or an admin. */
  app.delete("/projects/:id/updates/:updateId", authenticated, async (request, reply) => {
    const viewer = await viewerOrReply(request, reply);
    if (!viewer) return;
    const { id, updateId } = request.params as { id: string; updateId: string };
    const done = await changeProject(db!, id, reply, async (tx, project) => {
      const update = await updateOrRefuse(tx, project.id, updateId);
      if (![update.authorId, project.ownerId].includes(viewer.id) && viewer.role !== "admin") {
        throw new Refusal(403, "forbidden");
      }
      await tx
        .update(projectUpdates)
        .set({ body: null, deletedAt: new Date() })
        .where(eq(projectUpdates.id, update.id));
    });
    if (!done) return;
    return reply.code(204).send();
  });
}
