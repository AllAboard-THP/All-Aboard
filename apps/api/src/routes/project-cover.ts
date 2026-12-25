/** Cover of a project (Docs/product/projects.md, slice 13): upload, removal, files. */
import { randomUUID } from "node:crypto";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import type { ProjectResponse } from "@allaboard/types";
import { isUuid } from "../auth/passkey/config.js";
import { verifySession } from "../auth/session.js";
import type { AppDatabase } from "../db/client.js";
import { projectReports, projects } from "../db/schema.js";
import { getJwtUser, resolveAuthenticatedUser } from "../lib/auth-helpers.js";
import { COVER_FORMATS, getProjectCoverStorage } from "../lib/project-cover-storage.js";
import { clearProjectCover, releaseCovers } from "../lib/project-covers.js";
import { loadProject } from "../lib/projects-query.js";
import { createRollingLimit } from "../lib/rolling-limit.js";
import { COVER_MAX_BYTES, processCoverImage } from "../services/project-cover-image.js";

/** Uploads one member can send in a rolling hour, refused files included. */
export const COVER_UPLOADS_PER_HOUR = 20;

const formatSchema = z.object({ format: z.enum(["page", "thumb", "share"]).default("page") });

const ERROR_STATUS = {
  invalid_image: 400,
  image_too_small: 400,
  image_too_large: 413,
} as const;

export function registerProjectCoverRoutes(app: FastifyInstance, db: AppDatabase | null) {
  const uploadAllowed = createRollingLimit(COVER_UPLOADS_PER_HOUR, 60 * 60 * 1000);

  const viewerOf = (request: FastifyRequest) => {
    const jwtUser = getJwtUser(request);
    return resolveAuthenticatedUser(db!, jwtUser.sub, jwtUser.role);
  };

  async function findProject(id: string) {
    if (!isUuid(id)) return null;
    const [row] = await db!
      .select()
      .from(projects)
      .where(and(eq(projects.id, id), isNull(projects.deletedAt)));
    return row ?? null;
  }

  // A scope of its own: the other routes keep refusing image bodies.
  void app.register(async (scope) => {
    scope.addContentTypeParser(
      ["image/jpeg", "image/png", "image/webp"],
      { parseAs: "buffer", bodyLimit: COVER_MAX_BYTES },
      (_request, body, done) => done(null, body),
    );
    /** The body is the file. Its description goes with the texts (`coverAlt`). */
    scope.put(
      "/projects/:id/cover",
      {
        // Before the file is read.
        onRequest: [app.authenticate],
        errorHandler: (error, _request, reply) => {
          if (error.code === "FST_ERR_CTP_BODY_TOO_LARGE") {
            return reply.code(413).send({ error: "image_too_large" });
          }
          if (error.code === "FST_ERR_CTP_INVALID_MEDIA_TYPE") {
            return reply.code(400).send({ error: "invalid_image" });
          }
          throw error;
        },
      },
      async (request, reply): Promise<ProjectResponse | void> => {
        if (!db) return reply.code(503).send({ error: "database_unavailable" });
        const viewer = await viewerOf(request);
        if (!viewer) return reply.code(401).send({ error: "unauthorized" });
        const { id } = request.params as { id: string };
        const project = await findProject(id);
        if (!project) return reply.code(404).send({ error: "project_not_found" });
        if (project.ownerId !== viewer.id) return reply.code(403).send({ error: "forbidden" });
        if (!uploadAllowed(viewer.id)) return reply.code(429).send({ error: "rate_limited" });
        const result: Awaited<ReturnType<typeof processCoverImage>> =
          Buffer.isBuffer(request.body) ?
            await processCoverImage(request.body)
          : { error: "invalid_image" };
        if ("error" in result) {
          return reply.code(ERROR_STATUS[result.error]).send({ error: result.error });
        }

        const version = randomUUID();
        await getProjectCoverStorage().save(project.id, version, result.images);
        let replaced: string | null = null;
        const saved = await db.transaction(async (tx) => {
          const [current] = await tx
            .select({ coverVersion: projects.coverVersion })
            .from(projects)
            .where(and(eq(projects.id, project.id), isNull(projects.deletedAt)))
            .for("update");
          if (!current) return false;
          replaced = current.coverVersion;
          await tx
            .update(projects)
            .set({ coverVersion: version, coverRemovedAt: null, updatedAt: new Date() })
            .where(eq(projects.id, project.id));
          return true;
        });
        // Deleted while the image was processed: its files go too.
        await releaseCovers(db, request.log, project.id, [saved ? replaced : version]);
        if (!saved) return reply.code(404).send({ error: "project_not_found" });
        return { item: (await loadProject(db, project.id, viewer.id))! };
      },
    );
  });

  app.delete(
    "/projects/:id/cover",
    { preHandler: [app.authenticate] },
    async (request, reply) => {
      if (!db) return reply.code(503).send({ error: "database_unavailable" });
      const viewer = await viewerOf(request);
      if (!viewer) return reply.code(401).send({ error: "unauthorized" });
      const { id } = request.params as { id: string };
      const project = await findProject(id);
      if (!project) return reply.code(404).send({ error: "project_not_found" });
      const isOwner = project.ownerId === viewer.id;
      if (!isOwner && viewer.role !== "admin") {
        return reply.code(403).send({ error: "forbidden" });
      }
      const removed = await db.transaction((tx) =>
        clearProjectCover(tx, project.id, { byModeration: !isOwner }),
      );
      await releaseCovers(db, request.log, project.id, [removed]);
      return reply.code(204).send();
    },
  );

  /** Public for the cover the project shows; admins also read one kept for an open report. */
  app.get("/projects/:id/cover/:version", async (request, reply) => {
    if (!db) return reply.code(503).send({ error: "database_unavailable" });
    const { id, version } = request.params as { id: string; version: string };
    const query = formatSchema.safeParse(request.query);
    if (!query.success) return reply.code(400).send({ error: "invalid_query" });
    const notFound = () => reply.code(404).send({ error: "cover_not_found" });
    if (!isUuid(id) || !isUuid(version)) return notFound();

    const project = await findProject(id);
    const current = project?.coverVersion === version.toLowerCase();
    if (!current && !(await adminReadsReported(request, id, version))) return notFound();
    const image = await getProjectCoverStorage().read(
      id.toLowerCase(),
      version.toLowerCase(),
      query.data.format,
    );
    if (!image) return notFound();
    return (
      reply
        .type(COVER_FORMATS[query.data.format].contentType)
        .header("X-Content-Type-Options", "nosniff")
        // Private: a proxy must not keep serving an image that was removed.
        .header("Cache-Control", current ? "private, max-age=86400" : "private, no-store")
        .send(image)
    );
  });

  async function adminReadsReported(
    request: FastifyRequest,
    projectId: string,
    version: string,
  ): Promise<boolean> {
    if (!(await verifySession(request, db))) return false;
    if ((await viewerOf(request))?.role !== "admin") return false;
    const [report] = await db!
      .select({ id: projectReports.id })
      .from(projectReports)
      .where(
        and(
          eq(projectReports.projectId, projectId),
          eq(projectReports.snapshotCoverVersion, version),
          eq(projectReports.status, "open"),
        ),
      )
      .limit(1);
    return Boolean(report);
  }
}
