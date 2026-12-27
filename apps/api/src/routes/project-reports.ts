/**
 * Project reports (Docs/product/projects.md, slice 12): a member reports a
 * project, an admin handles it. The team never learns about a report.
 */
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { and, asc, count, desc, eq, gt, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import type {
  AdminProjectReport,
  AdminProjectReportsResponse,
  AdminProjectReportUser,
  CreateProjectReportResponse,
  ProjectReportStatus,
  UpdateAdminProjectReportResponse,
} from "@allaboard/types";
import { isUuid } from "../auth/passkey/config.js";
import type { AppDatabase } from "../db/client.js";
import { projectReports, projects, users } from "../db/schema.js";
import {
  getJwtUser,
  resolveAuthenticatedUser,
  type AuthenticatedUser,
} from "../lib/auth-helpers.js";
import { clearProjectCover, releaseCovers } from "../lib/project-covers.js";
import { softDeleteProject } from "../lib/project-deletion.js";
import { isProjectContributor } from "../lib/project-team.js";
import { updatesToReport } from "../lib/project-updates.js";
import { loadRepoProofs } from "../lib/repo-proofs.js";
import { displayNameFromUser } from "../lib/user-mappers.js";

/** Reports one member can send in a rolling 24 hours. */
export const PROJECT_REPORTS_PER_DAY = 10;

const DAY_MS = 24 * 60 * 60 * 1000;
const ADMIN_LIST_MAX = 200;

const statusSchema = z.enum(["open", "resolved", "dismissed"]);

const createBodySchema = z
  .object({
    reason: z.enum(["inappropriate", "spam", "not_theirs", "other"]),
    details: z
      .string()
      .trim()
      .max(1000)
      .optional()
      .transform((value) => value || undefined),
  })
  .strict();

const updateBodySchema = z
  .object({
    status: statusSchema,
    deleteProject: z.boolean().optional(),
    removeCover: z.boolean().optional(),
  })
  .strict()
  .refine((body) => !(body.deleteProject || body.removeCover) || body.status === "resolved", {
    message: "action_requires_resolved",
  });

const listQuerySchema = z.object({ status: statusSchema.or(z.literal("all")).default("open") });

type UserRow = typeof users.$inferSelect;

function toAdminUser(row: UserRow): AdminProjectReportUser {
  return { id: row.id, displayName: displayNameFromUser(row), email: row.email };
}

async function loadAdminProjectReports(
  db: AppDatabase,
  filter: { status?: ProjectReportStatus; id?: string },
): Promise<AdminProjectReport[]> {
  const rows = await db
    .select({ report: projectReports, project: projects })
    .from(projectReports)
    .innerJoin(projects, eq(projectReports.projectId, projects.id))
    .where(
      and(
        filter.status ? eq(projectReports.status, filter.status) : undefined,
        filter.id ? eq(projectReports.id, filter.id) : undefined,
      ),
    )
    .orderBy(asc(sql`${projectReports.status} <> 'open'`), desc(projectReports.createdAt))
    .limit(ADMIN_LIST_MAX);
  if (rows.length === 0) return [];

  const userIds = new Set(
    rows.flatMap(({ report, project }) => [
      report.reporterId,
      project.ownerId,
      ...(report.handledBy ? [report.handledBy] : []),
      ...(report.snapshotUpdates ?? []).map((update) => update.authorId),
    ]),
  );
  const userRows = await db
    .select()
    .from(users)
    .where(inArray(users.id, [...userIds]));
  const proofs = await loadRepoProofs(db, [...new Set(rows.map((row) => row.project.id))]);
  const people = new Map(userRows.map((row) => [row.id, toAdminUser(row)]));

  return rows.map(({ report, project }) => {
    const handledBy = report.handledBy ? people.get(report.handledBy) : undefined;
    return {
      id: report.id,
      reason: report.reason,
      ...(report.details ? { details: report.details } : {}),
      status: report.status,
      createdAt: report.createdAt.toISOString(),
      ...(report.handledAt ? { handledAt: report.handledAt.toISOString() } : {}),
      ...(handledBy ? { handledBy } : {}),
      reporter: people.get(report.reporterId)!,
      project: {
        id: project.id,
        title: project.title,
        owner: people.get(project.ownerId)!,
        deleted: project.deletedAt !== null,
        ...proofs.of(project.id, project.ownerId),
      },
      reported: {
        title: report.snapshotTitle,
        summary: report.snapshotSummary,
        ...(report.snapshotDemoUrl ? { demoUrl: report.snapshotDemoUrl } : {}),
        ...(report.snapshotCoverVersion
          ? {
              cover: {
                version: report.snapshotCoverVersion,
                current: report.snapshotCoverVersion === project.coverVersion,
              },
            }
          : {}),
        updates: (report.snapshotUpdates ?? []).map(({ authorId, body, createdAt }) => {
          const author = people.get(authorId);
          return { body, createdAt, ...(author ? { author } : {}) };
        }),
      },
    };
  });
}

export function registerProjectReportRoutes(app: FastifyInstance, db: AppDatabase | null) {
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

  async function adminOrReply(
    request: FastifyRequest,
    reply: FastifyReply,
  ): Promise<AuthenticatedUser | null> {
    const viewer = await viewerOrReply(request, reply);
    if (viewer && viewer.role !== "admin") {
      void reply.code(403).send({ error: "forbidden" });
      return null;
    }
    return viewer;
  }

  app.post(
    "/projects/:id/reports",
    { preHandler: [app.authenticate] },
    async (request, reply): Promise<CreateProjectReportResponse | void> => {
      const viewer = await viewerOrReply(request, reply);
      if (!viewer) return;
      const { id } = request.params as { id: string };
      if (!isUuid(id)) {
        return reply.code(404).send({ error: "project_not_found" });
      }
      const parsed = createBodySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: "invalid_body" });
      }

      const result = await db!.transaction(async (tx) => {
        // Shared lock: the snapshot is the page of this moment, and a deletion
        // running at the same time either closes this report or hides the project.
        const [project] = await tx
          .select()
          .from(projects)
          .where(and(eq(projects.id, id), isNull(projects.deletedAt)))
          .for("share");
        if (!project) return { status: 404, error: "project_not_found" };
        if (
          project.ownerId === viewer.id ||
          (await isProjectContributor(tx, project.id, viewer.id))
        ) {
          return { status: 403, error: "own_project" };
        }
        const [existing] = await tx
          .select({ id: projectReports.id })
          .from(projectReports)
          .where(
            and(
              eq(projectReports.projectId, project.id),
              eq(projectReports.reporterId, viewer.id),
              eq(projectReports.status, "open"),
            ),
          );
        if (existing) return { status: 409, error: "already_reported" };
        const [recent] = await tx
          .select({ value: count() })
          .from(projectReports)
          .where(
            and(
              eq(projectReports.reporterId, viewer.id),
              gt(projectReports.createdAt, new Date(Date.now() - DAY_MS)),
            ),
          );
        if ((recent?.value ?? 0) >= PROJECT_REPORTS_PER_DAY) {
          return { status: 429, error: "rate_limited" };
        }
        const [row] = await tx
          .insert(projectReports)
          .values({
            projectId: project.id,
            reporterId: viewer.id,
            reason: parsed.data.reason,
            details: parsed.data.details,
            snapshotTitle: project.title,
            snapshotSummary: project.summary,
            snapshotDemoUrl: project.demoUrl,
            snapshotCoverVersion: project.coverVersion,
            snapshotUpdates: await updatesToReport(tx, project.id),
          })
          // Two clicks at once: the unique index keeps one.
          .onConflictDoNothing()
          .returning();
        return row ? { row } : { status: 409, error: "already_reported" };
      });
      if (!("row" in result)) {
        return reply.code(result.status!).send({ error: result.error });
      }
      const { row } = result;
      request.log.info({ reportId: row!.id, reason: row!.reason }, "project report created");
      return reply.code(201).send({
        item: { id: row!.id, status: row!.status, createdAt: row!.createdAt.toISOString() },
      });
    },
  );

  app.get(
    "/admin/project-reports",
    { preHandler: [app.authenticate] },
    async (request, reply): Promise<AdminProjectReportsResponse | void> => {
      if (!(await adminOrReply(request, reply))) return;
      const parsed = listQuerySchema.safeParse(request.query);
      if (!parsed.success) {
        return reply.code(400).send({ error: "invalid_status" });
      }
      const { status } = parsed.data;
      return {
        items: await loadAdminProjectReports(db!, status === "all" ? {} : { status }),
      };
    },
  );

  app.patch(
    "/admin/project-reports/:id",
    { preHandler: [app.authenticate] },
    async (request, reply): Promise<UpdateAdminProjectReportResponse | void> => {
      const admin = await adminOrReply(request, reply);
      if (!admin) return;
      const { id } = request.params as { id: string };
      const [report] = isUuid(id)
        ? await db!.select().from(projectReports).where(eq(projectReports.id, id))
        : [];
      if (!report) {
        return reply.code(404).send({ error: "report_not_found" });
      }
      const parsed = updateBodySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: "invalid_body" });
      }
      const { status, deleteProject, removeCover } = parsed.data;
      const reopened = status === "open";

      let covers = [report.snapshotCoverVersion];
      const conflict = await db!.transaction(async (tx) => {
        if (reopened) {
          // The reporter may have sent a new one since: one open report per member and project.
          const [other] = await tx
            .select({ id: projectReports.id })
            .from(projectReports)
            .where(
              and(
                eq(projectReports.projectId, report.projectId),
                eq(projectReports.reporterId, report.reporterId),
                eq(projectReports.status, "open"),
              ),
            );
          if (other && other.id !== report.id) return "already_reported" as const;
        }
        // The project first, then its reports: the order of every other change.
        if (deleteProject) covers = await softDeleteProject(tx, report.projectId, admin.id);
        else if (removeCover) {
          const removed = await clearProjectCover(tx, report.projectId, {
            byModeration: true,
            onlyVersion: report.snapshotCoverVersion,
          });
          // Replaced or removed since: the admin has not seen what is there now.
          if (!removed) return "cover_changed" as const;
        }
        await tx
          .update(projectReports)
          .set({
            status,
            handledBy: reopened ? null : admin.id,
            handledAt: reopened ? null : new Date(),
          })
          .where(eq(projectReports.id, report.id));
        return null;
      });
      if (conflict) {
        return reply.code(409).send({ error: conflict });
      }
      // A closed report no longer keeps the cover it named.
      if (!reopened) await releaseCovers(db!, request.log, report.projectId, covers);
      request.log.info(
        {
          reportId: report.id,
          status,
          deleteProject: Boolean(deleteProject),
          removeCover: Boolean(removeCover),
        },
        "project report handled",
      );
      const [item] = await loadAdminProjectReports(db!, { id: report.id });
      return { item: item! };
    },
  );
}
