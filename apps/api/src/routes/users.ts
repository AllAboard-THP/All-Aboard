import { and, desc, eq, isNull } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import type {
  MemberSearchResponse,
  PublicUserResponse,
  UpdateUserMeResponse,
} from "@allaboard/types";
import { isUuid } from "../auth/passkey/config.js";
import type { AppDatabase } from "../db/client.js";
import { githubAccounts, helpRequests, responses, skills, subjects, users } from "../db/schema.js";
import { getJwtUser } from "../lib/auth-helpers.js";
import { getGithubConfig } from "../lib/github-api.js";
import { rowToHelpRequest, rowToResponse } from "../lib/mappers.js";
import { createRollingLimit } from "../lib/rolling-limit.js";
import {
  parsePublicUserQuery,
  updateUserMeBodySchema,
} from "../lib/schemas.js";
import {
  rowToUserProfile,
  rowToUserPublicProfile,
} from "../lib/user-mappers.js";
import {
  MEMBER_SEARCHES_PER_DAY,
  MEMBER_SEARCHES_PER_MINUTE,
  parseMemberSearchQuery,
  searchMembers,
} from "../services/member-search.js";
import {
  countUserPosts,
  countUserResponses,
  loadCompetenceSubjects,
  loadUserFromJwtSub,
  loadUserById,
  syncMentorSubjects,
} from "../services/user-profile.js";

export function registerUserRoutes(
  app: FastifyInstance,
  db: AppDatabase | null,
) {
  const minuteAllowed = createRollingLimit(MEMBER_SEARCHES_PER_MINUTE, 60 * 1000);
  const dayAllowed = createRollingLimit(MEMBER_SEARCHES_PER_DAY, 24 * 60 * 60 * 1000);

  app.patch(
    "/users/me",
    { preHandler: [app.authenticate] },
    async (request, reply): Promise<UpdateUserMeResponse | void> => {
      if (!db) {
        return reply.code(503).send({ error: "database_unavailable" });
      }
      const parsed = updateUserMeBodySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: "invalid_body" });
      }

      const jwtUser = getJwtUser(request);
      const row = await loadUserFromJwtSub(db, jwtUser.sub);
      if (!row) {
        return reply.code(404).send({ error: "user_not_found" });
      }

      const data = parsed.data;
      const patch: Partial<typeof users.$inferInsert> = {
        updatedAt: new Date(),
      };
      if (data.fullName !== undefined) patch.fullName = data.fullName.trim();
      if (data.headline !== undefined) {
        patch.headline = data.headline?.trim() || null;
      }
      if (data.bio !== undefined) patch.bio = data.bio?.trim() || null;
      if (data.avatarUrl !== undefined) {
        patch.avatarUrl = data.avatarUrl?.trim() || null;
      }
      if (data.educationLevel !== undefined) {
        patch.educationLevel = data.educationLevel?.trim() || null;
      }
      if (data.notifyOnComment !== undefined) {
        patch.notifyOnComment = data.notifyOnComment;
      }
      if (data.notifyOnMessage !== undefined) {
        patch.notifyOnMessage = data.notifyOnMessage;
      }
      if (data.notifyOnMission !== undefined) {
        patch.notifyOnMission = data.notifyOnMission;
      }
      if (data.contactPolicy !== undefined) {
        patch.contactPolicy = data.contactPolicy;
      }
      if (data.connectionsVisibility !== undefined) {
        patch.connectionsVisibility = data.connectionsVisibility;
      }
      if (data.searchable !== undefined) patch.searchable = data.searchable;
      if (data.certificationTags !== undefined) {
        patch.certificationTags = data.certificationTags.map((t) =>
          t.trim().toLowerCase(),
        );
      }

      await db.update(users).set(patch).where(eq(users.id, row.id));

      if (data.subjectIds !== undefined) {
        await syncMentorSubjects(db, row.id, data.subjectIds);
      }

      const updated = await loadUserFromJwtSub(db, jwtUser.sub);
      if (!updated) {
        return reply.code(404).send({ error: "user_not_found" });
      }
      const competenceSubjects = await loadCompetenceSubjects(db, updated.id);
      return { item: rowToUserProfile(updated, competenceSubjects) };
    },
  );

  /** Members by name, by skill, or both (member-search.md). Never a list to browse. */
  app.get(
    "/users",
    { preHandler: [app.authenticate] },
    async (request, reply): Promise<MemberSearchResponse | void> => {
      if (!db) {
        return reply.code(503).send({ error: "database_unavailable" });
      }
      const viewer = await loadUserFromJwtSub(db, getJwtUser(request).sub);
      if (!viewer) {
        return reply.code(404).send({ error: "user_not_found" });
      }
      const query = parseMemberSearchQuery(request.query as Record<string, unknown>);
      if (typeof query === "string") return reply.code(400).send({ error: query });
      const { words, skill: slug, page } = query;
      const [skill] =
        slug ?
          await db
            .select({ id: skills.id })
            .from(skills)
            .where(and(eq(skills.slug, slug), eq(skills.active, true)))
        : [];
      if (slug && !skill) {
        return reply.code(404).send({ error: "skill_not_found" });
      }
      if (!minuteAllowed(viewer.id) || !dayAllowed(viewer.id)) {
        return reply.code(429).send({ error: "rate_limited" });
      }
      return searchMembers(db, viewer.id, { words, skillId: skill?.id, page });
    },
  );

  app.get(
    "/users/:id",
    async (request, reply): Promise<PublicUserResponse | void> => {
      if (!db) {
        return reply.code(503).send({ error: "database_unavailable" });
      }

      const { id } = request.params as { id: string };
      const row = isUuid(id) ? await loadUserById(db, id) : null;
      if (!row) {
        return reply.code(404).send({ error: "user_not_found" });
      }

      const query = parsePublicUserQuery(
        request.query as Record<string, unknown>,
      );
      const competenceSubjects = await loadCompetenceSubjects(db, row.id);
      const stats = {
        postsCount: await countUserPosts(db, row.id),
        responsesCount: await countUserResponses(db, row.id),
      };
      const [github] =
        getGithubConfig() ?
          await db
            .select({ login: githubAccounts.login })
            .from(githubAccounts)
            .where(and(eq(githubAccounts.userId, row.id), eq(githubAccounts.showOnProfile, true)))
        : [];
      const profile = {
        ...rowToUserPublicProfile(row, stats, competenceSubjects),
        ...(github ? { githubLogin: github.login } : {}),
      };

      if (query.tab === "responses") {
        const responseRows = await db
          .select()
          .from(responses)
          .where(eq(responses.authorId, row.id))
          .orderBy(desc(responses.createdAt))
          .limit(query.limit)
          .offset(query.offset);
        const items = responseRows.map((r) =>
          rowToResponse({ ...r, authorId: row.id }),
        );
        return {
          profile,
          tab: "responses" as const,
          items,
          pagination: {
            page: query.page,
            limit: query.limit,
            total: stats.responsesCount,
          },
        };
      }

      const postRows = await db
        .select({
          helpRequest: helpRequests,
          subject: subjects,
        })
        .from(helpRequests)
        .leftJoin(subjects, eq(helpRequests.subjectId, subjects.id))
        .where(
          and(
            eq(helpRequests.authorId, row.id),
            isNull(helpRequests.deletedAt),
            eq(helpRequests.flaggedForModeration, false),
          ),
        )
        .orderBy(desc(helpRequests.createdAt))
        .limit(query.limit)
        .offset(query.offset);

      const items = postRows.map(({ helpRequest, subject }) =>
        rowToHelpRequest({ ...helpRequest, authorId: row.id }, subject),
      );

      return {
        profile,
        tab: "posts" as const,
        items,
        pagination: {
          page: query.page,
          limit: query.limit,
          total: stats.postsCount,
        },
      };
    },
  );
}
