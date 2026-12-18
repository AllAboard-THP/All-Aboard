/**
 * Projects (Docs/product/projects.md, slice 1): any member shows their work,
 * with a README-like page and an optional GitHub repository. Postgres only.
 */
import type { FastifyInstance, FastifyReply } from "fastify";
import { and, count, eq, gt, inArray, isNull } from "drizzle-orm";
import type { ProjectResponse, UserProjectsResponse } from "@allaboard/types";
import type { EvaluateModerationFn } from "../agent/moderation.js";
import { isUuid } from "../auth/passkey/config.js";
import type { AppDatabase } from "../db/client.js";
import { projects, projectSkills, skills } from "../db/schema.js";
import {
  getJwtUser,
  resolveAuthenticatedUser,
  type AuthenticatedUser,
} from "../lib/auth-helpers.js";
import { loadProject, loadProjects, type ProjectRow } from "../lib/projects-query.js";
import { createProjectBodySchema, updateProjectBodySchema } from "../lib/schemas.js";
import {
  contentShouldBeFlagged,
  moderationContentFromFields,
} from "../services/profanity.js";
import { loadUserById } from "../services/user-profile.js";

/** Projects one member can create in a rolling 24 hours. */
export const PROJECTS_PER_DAY = 10;

const DAY_MS = 24 * 60 * 60 * 1000;

function emptyToNull(value: string | null | undefined): string | null | undefined {
  if (value === undefined) return undefined;
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

export function registerProjectRoutes(
  app: FastifyInstance,
  db: AppDatabase | null,
  evaluateModeration: EvaluateModerationFn,
) {
  async function flagged(fields: Array<string | null | undefined>): Promise<boolean> {
    const content = moderationContentFromFields(fields);
    return content.length > 0 && contentShouldBeFlagged(db!, content, evaluateModeration);
  }

  async function viewerOrReply(
    request: { user: unknown },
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

  async function findProject(id: string): Promise<ProjectRow | null> {
    if (!isUuid(id)) return null;
    const [row] = await db!
      .select()
      .from(projects)
      .where(and(eq(projects.id, id), isNull(projects.deletedAt)))
      .limit(1);
    return row ?? null;
  }

  /** Unknown or inactive skill ids are refused rather than silently dropped. */
  async function checkSkillIds(ids: string[]): Promise<boolean> {
    if (ids.length === 0) return true;
    const rows = await db!
      .select({ id: skills.id })
      .from(skills)
      .where(and(inArray(skills.id, ids), eq(skills.active, true)));
    return rows.length === ids.length;
  }

  app.get(
    "/projects/:id",
    { preHandler: [app.authenticate] },
    async (request, reply): Promise<ProjectResponse | void> => {
      const viewer = await viewerOrReply(request, reply);
      if (!viewer) return;
      const { id } = request.params as { id: string };
      const item = isUuid(id) ? await loadProject(db!, id) : null;
      if (!item) {
        return reply.code(404).send({ error: "project_not_found" });
      }
      return { item };
    },
  );

  app.post(
    "/projects",
    { preHandler: [app.authenticate] },
    async (request, reply): Promise<ProjectResponse | void> => {
      const viewer = await viewerOrReply(request, reply);
      if (!viewer) return;
      const parsed = createProjectBodySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: "invalid_body" });
      }
      const body = parsed.data;
      const skillIds = [...new Set(body.skillIds ?? [])];
      if (!(await checkSkillIds(skillIds))) {
        return reply.code(404).send({ error: "skill_not_found" });
      }

      const [recent] = await db!
        .select({ value: count() })
        .from(projects)
        .where(
          and(
            eq(projects.ownerId, viewer.id),
            gt(projects.createdAt, new Date(Date.now() - DAY_MS)),
          ),
        );
      if ((recent?.value ?? 0) >= PROJECTS_PER_DAY) {
        return reply.code(429).send({ error: "rate_limited" });
      }

      if (await flagged([body.title, body.summary, body.bodyMarkdown])) {
        return reply.code(422).send({ error: "content_rejected" });
      }

      const projectId = await db!.transaction(async (tx) => {
        const [row] = await tx
          .insert(projects)
          .values({
            ownerId: viewer.id,
            title: body.title,
            summary: body.summary,
            bodyMarkdown: emptyToNull(body.bodyMarkdown) ?? null,
            githubRepoUrl: emptyToNull(body.githubRepoUrl) ?? null,
          })
          .returning({ id: projects.id });
        if (skillIds.length > 0) {
          await tx
            .insert(projectSkills)
            .values(skillIds.map((skillId) => ({ projectId: row!.id, skillId })));
        }
        return row!.id;
      });

      void reply.code(201);
      return { item: (await loadProject(db!, projectId))! };
    },
  );

  app.patch(
    "/projects/:id",
    { preHandler: [app.authenticate] },
    async (request, reply): Promise<ProjectResponse | void> => {
      const viewer = await viewerOrReply(request, reply);
      if (!viewer) return;
      const { id } = request.params as { id: string };
      const project = await findProject(id);
      if (!project) {
        return reply.code(404).send({ error: "project_not_found" });
      }
      if (project.ownerId !== viewer.id) {
        return reply.code(403).send({ error: "forbidden" });
      }
      const parsed = updateProjectBodySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: "invalid_body" });
      }
      const body = parsed.data;
      const skillIds = body.skillIds ? [...new Set(body.skillIds)] : undefined;
      if (skillIds && !(await checkSkillIds(skillIds))) {
        return reply.code(404).send({ error: "skill_not_found" });
      }
      if (await flagged([body.title, body.summary, body.bodyMarkdown])) {
        return reply.code(422).send({ error: "content_rejected" });
      }

      await db!.transaction(async (tx) => {
        await tx
          .update(projects)
          .set({
            ...(body.title ? { title: body.title } : {}),
            ...(body.summary ? { summary: body.summary } : {}),
            ...(body.bodyMarkdown !== undefined
              ? { bodyMarkdown: emptyToNull(body.bodyMarkdown) ?? null }
              : {}),
            ...(body.githubRepoUrl !== undefined
              ? { githubRepoUrl: emptyToNull(body.githubRepoUrl) ?? null }
              : {}),
            updatedAt: new Date(),
          })
          .where(eq(projects.id, project.id));
        if (skillIds) {
          await tx.delete(projectSkills).where(eq(projectSkills.projectId, project.id));
          if (skillIds.length > 0) {
            await tx
              .insert(projectSkills)
              .values(skillIds.map((skillId) => ({ projectId: project.id, skillId })));
          }
        }
      });

      return { item: (await loadProject(db!, project.id))! };
    },
  );

  /** Soft delete by the owner or an admin: `/p/[id]` stops resolving. */
  app.delete(
    "/projects/:id",
    { preHandler: [app.authenticate] },
    async (request, reply) => {
      const viewer = await viewerOrReply(request, reply);
      if (!viewer) return;
      const { id } = request.params as { id: string };
      const project = await findProject(id);
      if (!project) {
        return reply.code(404).send({ error: "project_not_found" });
      }
      if (project.ownerId !== viewer.id && viewer.role !== "admin") {
        return reply.code(403).send({ error: "forbidden" });
      }
      const now = new Date();
      await db!
        .update(projects)
        .set({ deletedAt: now, updatedAt: now })
        .where(eq(projects.id, project.id));
      void reply.code(204);
      return;
    },
  );

  /** Profile "Projects" card. Public, like the experiences. */
  app.get(
    "/users/:id/projects",
    async (request, reply): Promise<UserProjectsResponse | void> => {
      if (!db) {
        return reply.code(503).send({ error: "database_unavailable" });
      }
      const { id } = request.params as { id: string };
      const user = isUuid(id) ? await loadUserById(db, id) : null;
      if (!user) {
        return reply.code(404).send({ error: "user_not_found" });
      }
      return { items: await loadProjects(db, { where: eq(projects.ownerId, user.id) }) };
    },
  );
}
