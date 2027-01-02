import type { FastifyInstance } from "fastify";
import { and, eq, inArray, isNull, or, sql } from "drizzle-orm";
import type {
  CreateHelpRequestResponse,
  CreateResponseResponse,
  HelpRequestDetailResponse,
  SimilarHelpRequestsResponse,
  UpdateHelpRequestResponse,
  UpdateResponseResponse,
} from "@allaboard/types";
import type { AppDatabase } from "../db/client.js";
import { helpRequests, projects, responses, subjects, users } from "../db/schema.js";
import type { EvaluateModerationFn } from "../agent/moderation.js";
import type { EvaluateRoutingFn } from "../agent/routing.js";
import {
  enqueueHelpRequestCreated,
  enqueueHelpRequestSummary,
} from "../intuition/outbox.js";
import {
  getJwtUser,
  isAdminRole,
  normalizeTitle,
  resolveAuthenticatedUser,
  responseVisibleUnderCertificationFilter,
  roleFromJwtClaims,
} from "../lib/auth-helpers.js";
import { isUuid } from "../auth/passkey/config.js";
import { verifySession } from "../auth/session.js";
import {
  contentShouldBeFlagged,
  moderationContentFromFields,
} from "../services/profanity.js";
import { notifyReply } from "../services/help-request-push.js";
import { loadHelpRequestRow } from "../lib/help-request-query.js";
import { findSimilarRequests, SIMILAR_TITLE_MAX } from "../lib/similar-requests.js";
import { rowToHelpRequest, rowToResponse } from "../lib/mappers.js";
import { loadRequestProjects } from "../lib/project-help.js";
import { isProjectContributor } from "../lib/project-team.js";
import {
  authorProfileFor,
  loadAuthorProfiles,
} from "../services/user-profile.js";
import {
  createHelpRequestBodySchema,
  createResponseBodySchema,
  updateHelpRequestBodySchema,
  updateResponseBodySchema,
} from "../lib/schemas.js";

async function adjustSubjectPostsCount(
  db: AppDatabase,
  subjectId: string | null | undefined,
  delta: number,
): Promise<void> {
  if (!subjectId || delta === 0) return;
  await db
    .update(subjects)
    .set({
      postsCount: sql`GREATEST(0, ${subjects.postsCount} + ${delta})`,
      updatedAt: new Date(),
    })
    .where(eq(subjects.id, subjectId));
}

async function subjectExists(
  db: AppDatabase,
  subjectId: string,
): Promise<boolean> {
  const rows = await db
    .select({ id: subjects.id })
    .from(subjects)
    .where(eq(subjects.id, subjectId))
    .limit(1);
  return rows.length > 0;
}

async function certificationTagsByAuthorIds(
  db: AppDatabase,
  authorIds: string[],
): Promise<Map<string, string[]>> {
  const ids = [...new Set(authorIds)].filter((id) => isUuid(id));
  if (ids.length === 0) return new Map();
  const rows = await db
    .select({ id: users.id, certificationTags: users.certificationTags })
    .from(users)
    .where(inArray(users.id, ids));
  return new Map(rows.map((row) => [row.id, row.certificationTags ?? []]));
}

export function registerHelpRequestRoutes(
  app: FastifyInstance,
  db: AppDatabase | null,
  evaluateRouting: EvaluateRoutingFn,
  evaluateModeration: EvaluateModerationFn,
) {
  // Public, as the requests themselves: the form can be filled in before signing in.
  app.get(
    "/help-requests/similar",
    async (request, reply): Promise<SimilarHelpRequestsResponse | void> => {
      if (!db) {
        return reply.code(503).send({ error: "database_unavailable" });
      }
      const { title } = request.query as { title?: unknown };
      if (typeof title !== "string" || title.length > SIMILAR_TITLE_MAX) {
        return reply.code(400).send({ error: "invalid_query" });
      }
      return { items: await findSimilarRequests(db, title) };
    },
  );

  app.get(
    "/help-requests/:id",
    async (request, reply): Promise<HelpRequestDetailResponse | void> => {
      if (!db) {
        return reply.code(503).send({ error: "database_unavailable" });
      }
      const query = request.query as { filterByCertifications?: string };
      const filterByCertifications = query.filterByCertifications === "true";

      if (filterByCertifications) {
        if (!(await verifySession(request, db))) {
          return reply.code(401).send({ error: "unauthorized" });
        }
        const user = getJwtUser(request);
        const role = roleFromJwtClaims(user.sub, user.role);
        if (role !== "mentor") {
          return reply.code(403).send({ error: "forbidden" });
        }
      }

      const { id } = request.params as { id: string };
      const loaded = isUuid(id) ? await loadHelpRequestRow(db, id) : null;
      if (!loaded) {
        return reply.code(404).send({ error: "not_found" });
      }

      let viewerId: string | undefined;
      let viewerIsAdmin = false;
      if (filterByCertifications) {
        const jwtUser = getJwtUser(request);
        const authUser = await resolveAuthenticatedUser(
          db,
          jwtUser.sub,
          jwtUser.role,
        );
        if (authUser) {
          viewerId = authUser.id;
        }
        viewerIsAdmin = isAdminRole(
          roleFromJwtClaims(jwtUser.sub, jwtUser.role),
        );
      } else {
        try {
          if (await verifySession(request, db)) {
            const jwtUser = getJwtUser(request);
            const authUser = await resolveAuthenticatedUser(
              db,
              jwtUser.sub,
              jwtUser.role,
            );
            if (authUser) {
              viewerId = authUser.id;
            }
            viewerIsAdmin = isAdminRole(
              roleFromJwtClaims(jwtUser.sub, jwtUser.role),
            );
          }
        } catch {
          /* public */
        }
      }

      if (
        loaded.helpRequest.flaggedForModeration &&
        !viewerIsAdmin &&
        viewerId !== loaded.helpRequest.authorId
      ) {
        return reply.code(404).send({ error: "not_found" });
      }

      if (
        loaded.helpRequest.deletedAt &&
        !viewerIsAdmin &&
        viewerId !== loaded.helpRequest.authorId
      ) {
        return reply.code(404).send({ error: "not_found" });
      }

      const responseRows = await db
        .select()
        .from(responses)
        .where(eq(responses.helpRequestId, id))
        .orderBy(responses.createdAt);

      // Moderation first: every later filter and count starts from these rows.
      const allowedRows = viewerIsAdmin
        ? responseRows
        : responseRows.filter((r) => !r.flaggedForModeration);
      let visibleRows = allowedRows;
      if (filterByCertifications) {
        const certByAuthorId = await certificationTagsByAuthorIds(
          db,
          allowedRows.map((r) => r.authorId),
        );
        const requestTags = loaded.helpRequest.tags ?? [];
        visibleRows = allowedRows.filter(
          (r) =>
            // Never hidden: the reply that helped, and what the mentor wrote.
            r.id === loaded.helpRequest.helpfulResponseId ||
            r.authorId === viewerId ||
            responseVisibleUnderCertificationFilter(
              r.authorId,
              loaded.helpRequest.authorId,
              requestTags,
              certByAuthorId.get(r.authorId) ?? [],
            ),
        );
      }

      const authorProfiles = await loadAuthorProfiles(db, [
        loaded.helpRequest.authorId,
        ...visibleRows.map((row) => row.authorId),
      ]);
      const requestProjects = await loadRequestProjects(db, [loaded.helpRequest.projectId]);

      return {
        item: rowToHelpRequest(
          loaded.helpRequest,
          loaded.subject,
          authorProfileFor(authorProfiles, loaded.helpRequest.authorId),
          requestProjects.get(loaded.helpRequest.projectId ?? ""),
        ),
        responses: visibleRows.map((row) => ({
          ...rowToResponse(row, authorProfileFor(authorProfiles, row.authorId)),
          ...(row.id === loaded.helpRequest.helpfulResponseId ? { helpful: true as const } : {}),
        })),
        ...(filterByCertifications
          ? {
              certificationFilter: {
                applied: true as const,
                totalCount: allowedRows.length,
                visibleCount: visibleRows.length,
              },
            }
          : {}),
      };
    },
  );

  app.post(
    "/help-requests",
    { preHandler: [app.authenticate] },
    async (request, reply): Promise<CreateHelpRequestResponse | void> => {
      if (!db) {
        return reply.code(503).send({ error: "database_unavailable" });
      }
      const parsed = createHelpRequestBodySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: "invalid_body" });
      }
      const jwtUser = getJwtUser(request);
      const authUser = await resolveAuthenticatedUser(
        db,
        jwtUser.sub,
        jwtUser.role,
      );
      if (!authUser) {
        return reply.code(401).send({ error: "unauthorized" });
      }
      // Only the team can say its project needs help (projects.md, slices 8 and 9).
      let project: { id: string; title: string } | undefined;
      if (parsed.data.projectId) {
        const [row] = await db
          .select({ id: projects.id, title: projects.title, ownerId: projects.ownerId })
          .from(projects)
          .where(and(eq(projects.id, parsed.data.projectId), isNull(projects.deletedAt)))
          .limit(1);
        if (!row) {
          return reply.code(400).send({ error: "invalid_project" });
        }
        if (
          row.ownerId !== authUser.id &&
          !(await isProjectContributor(db, row.id, authUser.id))
        ) {
          return reply.code(403).send({ error: "project_not_owned" });
        }
        project = { id: row.id, title: row.title };
      }

      const norm = normalizeTitle(parsed.data.title);
      const dup = await db
        .select({ id: helpRequests.id })
        .from(helpRequests)
        .where(
          and(
            sql`regexp_replace(lower(trim(${helpRequests.title})), '[[:space:]]+', ' ', 'g') = ${norm}`,
            // The author is sent to the existing request: they must be able to open it.
            isNull(helpRequests.deletedAt),
            or(
              eq(helpRequests.flaggedForModeration, false),
              eq(helpRequests.authorId, authUser.id),
            ),
          ),
        )
        .limit(1);
      if (dup.length > 0) {
        return reply
          .code(409)
          .send({ error: "duplicate", existingId: dup[0]!.id });
      }

      if (parsed.data.subjectId) {
        const exists = await subjectExists(db, parsed.data.subjectId);
        if (!exists) {
          return reply.code(400).send({ error: "invalid_subject" });
        }
      }

      const tags = parsed.data.tags ?? [];
      const title = parsed.data.title.trim();
      const body = parsed.data.body?.trim() ?? "";
      const flagged = await contentShouldBeFlagged(
        db,
        moderationContentFromFields([
          title,
          body,
          parsed.data.codeSnippet,
        ]),
        evaluateModeration,
      );
      const now = new Date();
      const inserted = await db
        .insert(helpRequests)
        .values({
          title,
          body,
          authorId: authUser.id,
          tags,
          codeSnippet: parsed.data.codeSnippet,
          codeLanguage: parsed.data.codeLanguage ?? "plaintext",
          urgent: parsed.data.urgent ?? false,
          subjectId: parsed.data.subjectId,
          educationLevel: parsed.data.educationLevel,
          projectId: project?.id,
          flaggedForModeration: flagged,
          updatedAt: now,
        })
        .returning();
      const row = inserted[0];
      if (!row) {
        return reply.code(500).send({ error: "insert_failed" });
      }

      if (parsed.data.subjectId) {
        await adjustSubjectPostsCount(db, parsed.data.subjectId, 1);
      }

      await enqueueHelpRequestCreated(db, {
        id: row.id,
        title: row.title,
        authorId: row.authorId,
        tags: row.tags?.length ? row.tags : undefined,
      });

      const loaded = await loadHelpRequestRow(db, row.id);
      const item = rowToHelpRequest(
        loaded!.helpRequest,
        loaded!.subject,
        undefined,
        project,
      );
      // The routing only reads the title. A request with a description or code is
      // not a quick question, however short its title is: it stays with the members.
      const titleOnly = !body && !parsed.data.codeSnippet?.trim();
      const routing = titleOnly
        ? await evaluateRouting({
            title,
            ...(tags.length ? { tags } : {}),
            authorId: authUser.id,
          })
        : undefined;
      const hints = routing?.suggestRubberduckRedirect
        ? { rubberduckEligible: true as const }
        : undefined;
      void reply.code(201);
      return hints ? { item, hints } : { item };
    },
  );

  app.patch(
    "/help-requests/:id",
    { preHandler: [app.authenticate] },
    async (request, reply): Promise<UpdateHelpRequestResponse | void> => {
      if (!db) {
        return reply.code(503).send({ error: "database_unavailable" });
      }
      const parsed = updateHelpRequestBodySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: "invalid_body" });
      }

      const { id } = request.params as { id: string };
      const jwtUser = getJwtUser(request);
      const authUser = await resolveAuthenticatedUser(
        db,
        jwtUser.sub,
        jwtUser.role,
      );
      if (!authUser) {
        return reply.code(401).send({ error: "unauthorized" });
      }
      const loaded = isUuid(id) ? await loadHelpRequestRow(db, id) : null;
      if (!loaded) {
        return reply.code(404).send({ error: "not_found" });
      }
      const role = roleFromJwtClaims(jwtUser.sub, jwtUser.role);
      const isAuthor = loaded.helpRequest.authorId === authUser.id;
      if (!isAuthor && !isAdminRole(role)) {
        return reply.code(403).send({ error: "forbidden" });
      }

      if (parsed.data.subjectId) {
        const exists = await subjectExists(db, parsed.data.subjectId);
        if (!exists) {
          return reply.code(400).send({ error: "invalid_subject" });
        }
      }

      const oldSubjectId = loaded.helpRequest.subjectId;
      const newSubjectId =
        parsed.data.subjectId === null
          ? null
          : (parsed.data.subjectId ?? oldSubjectId);

      const nextTitle =
        parsed.data.title !== undefined
          ? parsed.data.title.trim()
          : loaded.helpRequest.title;
      const nextBody =
        parsed.data.body !== undefined
          ? parsed.data.body.trim()
          : loaded.helpRequest.body;
      const nextCodeSnippet =
        parsed.data.codeSnippet !== undefined
          ? parsed.data.codeSnippet
          : loaded.helpRequest.codeSnippet;
      const flagged = await contentShouldBeFlagged(
        db,
        moderationContentFromFields([nextTitle, nextBody, nextCodeSnippet]),
        evaluateModeration,
      );

      const updated = await db
        .update(helpRequests)
        .set({
          ...(parsed.data.title !== undefined
            ? { title: parsed.data.title.trim() }
            : {}),
          ...(parsed.data.body !== undefined
            ? { body: parsed.data.body.trim() }
            : {}),
          ...(parsed.data.codeSnippet !== undefined
            ? { codeSnippet: parsed.data.codeSnippet }
            : {}),
          ...(parsed.data.codeLanguage !== undefined
            ? { codeLanguage: parsed.data.codeLanguage }
            : {}),
          ...(parsed.data.tags !== undefined ? { tags: parsed.data.tags } : {}),
          ...(parsed.data.urgent !== undefined
            ? { urgent: parsed.data.urgent }
            : {}),
          ...(parsed.data.status !== undefined
            ? { status: parsed.data.status }
            : {}),
          // Open again: nothing has solved it yet.
          ...(parsed.data.status === "open" ? { helpfulResponseId: null } : {}),
          ...(parsed.data.educationLevel !== undefined
            ? { educationLevel: parsed.data.educationLevel }
            : {}),
          ...(parsed.data.subjectId !== undefined
            ? { subjectId: parsed.data.subjectId }
            : {}),
          flaggedForModeration: flagged,
          updatedAt: new Date(),
        })
        .where(eq(helpRequests.id, id))
        .returning();

      const row = updated[0];
      if (!row) {
        return reply.code(500).send({ error: "update_failed" });
      }

      if (parsed.data.subjectId !== undefined && oldSubjectId !== newSubjectId) {
        await adjustSubjectPostsCount(db, oldSubjectId, -1);
        await adjustSubjectPostsCount(db, newSubjectId, 1);
      }

      if (
        parsed.data.status === "resolved" &&
        loaded.helpRequest.status !== "resolved"
      ) {
        await enqueueHelpRequestSummary(db, id);
      }

      const reloaded = await loadHelpRequestRow(db, id);
      return {
        item: rowToHelpRequest(
          reloaded!.helpRequest,
          reloaded!.subject,
        ),
      };
    },
  );

  app.post(
    "/help-requests/:id/help-mentor",
    { preHandler: [app.authenticate] },
    async (request, reply): Promise<UpdateHelpRequestResponse | void> => {
      if (!db) {
        return reply.code(503).send({ error: "database_unavailable" });
      }
      const { id } = request.params as { id: string };
      const jwtUser = getJwtUser(request);
      const authUser = await resolveAuthenticatedUser(
        db,
        jwtUser.sub,
        jwtUser.role,
      );
      if (!authUser) {
        return reply.code(401).send({ error: "unauthorized" });
      }
      const loaded = isUuid(id) ? await loadHelpRequestRow(db, id) : null;
      if (!loaded) {
        return reply.code(404).send({ error: "not_found" });
      }
      if (loaded.helpRequest.authorId !== authUser.id) {
        return reply.code(403).send({ error: "forbidden" });
      }

      const updated = await db
        .update(helpRequests)
        .set({
          mentorHelpRequested: true,
          updatedAt: new Date(),
        })
        .where(eq(helpRequests.id, id))
        .returning();
      const row = updated[0];
      if (!row) {
        return reply.code(500).send({ error: "update_failed" });
      }

      const reloaded = await loadHelpRequestRow(db, id);
      void reply.code(200);
      return {
        item: rowToHelpRequest(
          reloaded!.helpRequest,
          reloaded!.subject,
        ),
      };
    },
  );

  app.post(
    "/help-requests/:id/responses",
    { preHandler: [app.authenticate] },
    async (request, reply): Promise<CreateResponseResponse | void> => {
      if (!db) {
        return reply.code(503).send({ error: "database_unavailable" });
      }
      const { id } = request.params as { id: string };
      const parsed = createResponseBodySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: "invalid_body" });
      }
      if (!isUuid(id)) {
        return reply.code(404).send({ error: "not_found" });
      }
      const helpRows = await db
        .select({ id: helpRequests.id })
        .from(helpRequests)
        .where(
          and(
            eq(helpRequests.id, id),
            // Nobody sees these on the site: nothing to reply to.
            isNull(helpRequests.deletedAt),
            eq(helpRequests.flaggedForModeration, false),
          ),
        )
        .limit(1);
      if (helpRows.length === 0) {
        return reply.code(404).send({ error: "not_found" });
      }
      const jwtUser = getJwtUser(request);
      const authUser = await resolveAuthenticatedUser(
        db,
        jwtUser.sub,
        jwtUser.role,
      );
      if (!authUser) {
        return reply.code(401).send({ error: "unauthorized" });
      }
      const body = parsed.data.body.trim();
      const flagged = await contentShouldBeFlagged(
        db,
        moderationContentFromFields([body, parsed.data.codeSnippet]),
        evaluateModeration,
      );
      const inserted = await db
        .insert(responses)
        .values({
          helpRequestId: id,
          body,
          authorId: authUser.id,
          codeSnippet: parsed.data.codeSnippet,
          codeLanguage: parsed.data.codeLanguage,
          flaggedForModeration: flagged,
        })
        .returning();
      const row = inserted[0];
      if (!row) {
        return reply.code(500).send({ error: "insert_failed" });
      }

      await db
        .update(helpRequests)
        .set({
          responsesCount: sql`${helpRequests.responsesCount} + 1`,
          updatedAt: new Date(),
        })
        .where(eq(helpRequests.id, id));

      // Web push to the author of the request. Never blocks the reply, never throws.
      void notifyReply(db, row);

      void reply.code(201);
      return { item: rowToResponse(row) };
    },
  );

  app.patch(
    "/help-requests/:id/responses/:responseId",
    { preHandler: [app.authenticate] },
    async (request, reply): Promise<UpdateResponseResponse | void> => {
      if (!db) {
        return reply.code(503).send({ error: "database_unavailable" });
      }
      const { id, responseId } = request.params as {
        id: string;
        responseId: string;
      };
      const parsed = updateResponseBodySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: "invalid_body" });
      }
      if (!isUuid(responseId)) {
        return reply.code(404).send({ error: "not_found" });
      }
      const rows = await db
        .select()
        .from(responses)
        .where(eq(responses.id, responseId))
        .limit(1);
      const row = rows[0];
      if (!row || row.helpRequestId !== id) {
        return reply.code(404).send({ error: "not_found" });
      }
      const jwtUser = getJwtUser(request);
      const authUser = await resolveAuthenticatedUser(
        db,
        jwtUser.sub,
        jwtUser.role,
      );
      if (!authUser) {
        return reply.code(401).send({ error: "unauthorized" });
      }
      if (row.authorId !== authUser.id) {
        return reply.code(403).send({ error: "forbidden" });
      }
      const nextBody =
        parsed.data.body !== undefined ? parsed.data.body.trim() : row.body;
      const nextCodeSnippet =
        parsed.data.codeSnippet !== undefined
          ? parsed.data.codeSnippet
          : row.codeSnippet;
      const flagged = await contentShouldBeFlagged(
        db,
        moderationContentFromFields([nextBody, nextCodeSnippet]),
        evaluateModeration,
      );
      const updated = await db
        .update(responses)
        .set({
          ...(parsed.data.body !== undefined
            ? { body: parsed.data.body.trim() }
            : {}),
          ...(parsed.data.codeSnippet !== undefined
            ? { codeSnippet: parsed.data.codeSnippet }
            : {}),
          ...(parsed.data.codeLanguage !== undefined
            ? { codeLanguage: parsed.data.codeLanguage }
            : {}),
          flaggedForModeration: flagged,
        })
        .where(eq(responses.id, responseId))
        .returning();
      const updatedRow = updated[0];
      if (!updatedRow) {
        return reply.code(500).send({ error: "update_failed" });
      }
      // The edit removed what moderation held: the author can read it from now on.
      if (row.flaggedForModeration) void notifyReply(db, updatedRow);
      return { item: rowToResponse(updatedRow) };
    },
  );

  app.delete(
    "/help-requests/:id",
    { preHandler: [app.authenticate] },
    async (request, reply) => {
      if (!db) {
        return reply.code(503).send({ error: "database_unavailable" });
      }
      const { id } = request.params as { id: string };
      const jwtUser = getJwtUser(request);
      const authUser = await resolveAuthenticatedUser(
        db,
        jwtUser.sub,
        jwtUser.role,
      );
      if (!authUser) {
        return reply.code(401).send({ error: "unauthorized" });
      }
      const loaded = isUuid(id) ? await loadHelpRequestRow(db, id) : null;
      if (!loaded || loaded.helpRequest.deletedAt) {
        return reply.code(404).send({ error: "not_found" });
      }
      const role = roleFromJwtClaims(jwtUser.sub, jwtUser.role);
      const isAuthor = loaded.helpRequest.authorId === authUser.id;
      if (!isAuthor && !isAdminRole(role)) {
        return reply.code(403).send({ error: "forbidden" });
      }

      const now = new Date();
      await db
        .update(helpRequests)
        .set({ deletedAt: now, updatedAt: now })
        .where(eq(helpRequests.id, id));

      await adjustSubjectPostsCount(db, loaded.helpRequest.subjectId, -1);

      void reply.code(204);
      return;
    },
  );

  app.delete(
    "/help-requests/:id/responses/:responseId",
    { preHandler: [app.authenticate] },
    async (request, reply) => {
      if (!db) {
        return reply.code(503).send({ error: "database_unavailable" });
      }
      const { id, responseId } = request.params as {
        id: string;
        responseId: string;
      };
      if (!isUuid(responseId)) {
        return reply.code(404).send({ error: "not_found" });
      }
      const rows = await db
        .select()
        .from(responses)
        .where(eq(responses.id, responseId))
        .limit(1);
      const row = rows[0];
      if (!row || row.helpRequestId !== id) {
        return reply.code(404).send({ error: "not_found" });
      }
      const jwtUser = getJwtUser(request);
      const authUser = await resolveAuthenticatedUser(
        db,
        jwtUser.sub,
        jwtUser.role,
      );
      if (!authUser) {
        return reply.code(401).send({ error: "unauthorized" });
      }
      if (row.authorId !== authUser.id) {
        return reply.code(403).send({ error: "forbidden" });
      }
      await db.delete(responses).where(eq(responses.id, responseId));
      const [parent] = await db
        .update(helpRequests)
        .set({
          responsesCount: sql`GREATEST(0, ${helpRequests.responsesCount} - 1)`,
          updatedAt: new Date(),
        })
        .where(eq(helpRequests.id, id))
        .returning({ status: helpRequests.status });
      // The summary may quote this reply.
      if (parent?.status === "resolved") await enqueueHelpRequestSummary(db, id);
      void reply.code(204);
      return;
    },
  );
}
