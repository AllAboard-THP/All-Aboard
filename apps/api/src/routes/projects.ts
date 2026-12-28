/**
 * Projects (Docs/product/projects.md, slice 1): any member shows their work,
 * with a README-like page and an optional GitHub repository. Postgres only.
 */
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { and, count, eq, exists, gt, inArray, isNull, or, sql } from "drizzle-orm";
import type {
  ProjectReadmeResponse,
  ProjectResponse,
  ProjectsResponse,
  ProjectVoteResponse,
  UserProjectSkillVouchesResponse,
  UserProjectsResponse,
} from "@allaboard/types";
import type { EvaluateModerationFn } from "../agent/moderation.js";
import { isUuid } from "../auth/passkey/config.js";
import { verifySession } from "../auth/session.js";
import type { AppDatabase } from "../db/client.js";
import {
  helpRequests,
  outboxEvents,
  projects,
  projectSkills,
  projectVotes,
  projectVoteSkills,
  skills,
} from "../db/schema.js";
import { enqueueProjectTerms } from "../intuition/project-publisher.js";
import { closeVotePositions, openVotePositions } from "../intuition/project-team-positions.js";
import { syncProjectVotePosition } from "../intuition/project-vote-positions.js";
import {
  getJwtUser,
  resolveAuthenticatedUser,
  type AuthenticatedUser,
} from "../lib/auth-helpers.js";
import { parseDemoUrl } from "../lib/demo-url.js";
import { githubReadAuthorization } from "../lib/github-api.js";
import {
  fetchGithubReadme,
  parseGithubRepoUrl,
  type GithubFetch,
} from "../lib/github-readme.js";
import {
  countProjectVotes,
  countSkillVouches,
  loadProject,
  projectVoteSignature,
  vouchedSkillIds,
  loadProjects,
  type ProjectRow,
} from "../lib/projects-query.js";
import { releaseCovers } from "../lib/project-covers.js";
import { softDeleteProject } from "../lib/project-deletion.js";
import { activeCall } from "../lib/project-help.js";
import { areProjectSkills } from "../lib/project-skills.js";
import { projectIdsWithOpenSpot } from "../lib/project-spots.js";
import { contributedProjectIds, isProjectContributor } from "../lib/project-team.js";
import {
  countMemberVouches,
  excludeEveryone,
  includeTeam,
  missingFromVote,
} from "../lib/project-team-votes.js";
import { createRollingLimit } from "../lib/rolling-limit.js";
import {
  createProjectBodySchema,
  PROJECT_BODY_MAX,
  projectReadmeQuerySchema,
  projectVoteBodySchema,
  projectsListQuerySchema,
  updateProjectBodySchema,
} from "../lib/schemas.js";
import {
  contentShouldBeFlagged,
  moderationContentFromFields,
} from "../services/profanity.js";
import { resetProjectRepository } from "../services/project-repo-check.js";
import { loadUserById } from "../services/user-profile.js";

/** Projects one member can create in a rolling 24 hours. */
export const PROJECTS_PER_DAY = 10;

/**
 * One event per vote row, overwritten on every change: the payload is the
 * current state (`value: null` once withdrawn), as `resource_vote.changed`.
 * Slice 4 reconciles the member's on-chain deposit with it.
 */
export const PROJECT_VOTE_CHANGED = "project_vote.changed";

/** +1 actions (vote or withdrawal) per member in a rolling 24 hours. */
export const PROJECT_VOTES_PER_DAY = 20;

type ProjectVoteRow = typeof projectVotes.$inferSelect;
type Tx = Parameters<Parameters<AppDatabase["transaction"]>[0]>[0];
type Reader = Pick<AppDatabase, "select">;

async function writeVoteEvent(tx: Tx, row: ProjectVoteRow, skillIds: string[] = []) {
  const payload = {
    voteId: row.id,
    projectId: row.projectId,
    voterId: row.voterId,
    value: row.revokedAt ? null : 1,
    // Skills vouched for (slice 7), kept for a later on-chain use.
    skillIds: row.revokedAt ? [] : skillIds,
    at: (row.revokedAt ?? row.updatedAt).toISOString(),
  };
  await tx
    .insert(outboxEvents)
    .values({ eventType: PROJECT_VOTE_CHANGED, aggregateId: row.id, payload })
    .onConflictDoUpdate({
      target: [outboxEvents.eventType, outboxEvents.aggregateId],
      set: { payload, processedAt: null, createdAt: sql`now()` },
    });
}

/** Withdraws an active +1 for the whole team, with its skills and its deposit. */
export async function withdrawVote(
  tx: Tx,
  project: { id: string; ownerId: string },
  vote: ProjectVoteRow,
): Promise<void> {
  const now = new Date();
  const [row] = await tx
    .update(projectVotes)
    .set({ revokedAt: now, updatedAt: now })
    .where(eq(projectVotes.id, vote.id))
    .returning();
  const closed = await excludeEveryone(tx, row!.id, now);
  await writeVoteEvent(tx, row!);
  await syncProjectVotePosition(tx, {
    voteId: row!.id,
    voterId: row!.voterId,
    project,
    voted: false,
  });
  await closeVotePositions(tx, row!, closed);
}

/** Projects per page of the hub. */
export const PROJECTS_PAGE_SIZE = 24;

/** README imports one member can run in a rolling hour (GitHub quota). */
export const README_IMPORTS_PER_HOUR = 30;

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;

function emptyToNull(value: string | null | undefined): string | null | undefined {
  if (value === undefined) return undefined;
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

export function registerProjectRoutes(
  app: FastifyInstance,
  db: AppDatabase | null,
  evaluateModeration: EvaluateModerationFn,
  options: { githubFetch?: GithubFetch } = {},
) {
  const readmeImportAllowed = createRollingLimit(README_IMPORTS_PER_HOUR, HOUR_MS);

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

  /** Viewer for public routes: null without a valid token. */
  async function optionalViewer(request: FastifyRequest): Promise<AuthenticatedUser | null> {
    if (!(await verifySession(request, db))) return null;
    const jwtUser = getJwtUser(request);
    return resolveAuthenticatedUser(db!, jwtUser.sub, jwtUser.role);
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

  /** Projects hub (slice 6): signed in, like `/missions`. */
  app.get(
    "/projects",
    { preHandler: [app.authenticate] },
    async (request, reply): Promise<ProjectsResponse | void> => {
      const viewer = await viewerOrReply(request, reply);
      if (!viewer) return;
      const parsed = projectsListQuerySchema.safeParse(request.query);
      if (!parsed.success) {
        return reply.code(400).send({ error: "invalid_query" });
      }
      const { sort, skill, help, spots, page } = parsed.data;
      let bySkillOrSpot;
      let skillId: string | undefined;
      if (skill) {
        const [skillRow] = await db!
          .select({ id: skills.id })
          .from(skills)
          .where(isUuid(skill) ? eq(skills.id, skill) : eq(skills.slug, skill.toLowerCase()))
          .limit(1);
        if (!skillRow) return { items: [], page, hasMore: false };
        skillId = skillRow.id;
      }
      if (spots) {
        // The skill someone brings, whether the project uses it already or not.
        bySkillOrSpot = inArray(projects.id, projectIdsWithOpenSpot(db!, skillId));
      } else if (skillId) {
        bySkillOrSpot = inArray(
          projects.id,
          db!
            .select({ id: projectSkills.projectId })
            .from(projectSkills)
            .where(eq(projectSkills.skillId, skillId)),
        );
      }
      const byHelp = help
        ? exists(
            db!
              .select({ one: sql`1` })
              .from(helpRequests)
              .where(and(eq(helpRequests.projectId, projects.id), activeCall)),
          )
        : undefined;
      const rows = await loadProjects(db!, {
        where: and(bySkillOrSpot, byHelp),
        sort,
        limit: PROJECTS_PAGE_SIZE + 1,
        offset: (page - 1) * PROJECTS_PAGE_SIZE,
      });
      return {
        items: rows.slice(0, PROJECTS_PAGE_SIZE),
        page,
        hasMore: rows.length > PROJECTS_PAGE_SIZE,
      };
    },
  );

  /** Preview only: nothing is saved until the form is submitted. */
  app.get(
    "/projects/readme",
    { preHandler: [app.authenticate] },
    async (request, reply): Promise<ProjectReadmeResponse | void> => {
      const viewer = await viewerOrReply(request, reply);
      if (!viewer) return;
      const parsed = projectReadmeQuerySchema.safeParse(request.query);
      const ref = parsed.success ? parseGithubRepoUrl(parsed.data.repo) : null;
      if (!ref) {
        return reply.code(400).send({ error: "invalid_repo" });
      }
      if (!readmeImportAllowed(viewer.id)) {
        return reply.code(429).send({ error: "rate_limited" });
      }
      const result = await fetchGithubReadme(ref, {
        fetch: options.githubFetch,
        authorization: githubReadAuthorization(),
      });
      if (!result.ok) {
        const status =
          result.error === "readme_not_found" ? 404
          : result.error === "github_rate_limited" ? 429
          : 502;
        return reply.code(status).send({ error: result.error });
      }
      if (result.readme.markdown.length > PROJECT_BODY_MAX) {
        return reply.code(422).send({ error: "readme_too_large" });
      }
      return result.readme;
    },
  );

  app.get(
    "/projects/:id",
    async (request, reply): Promise<ProjectResponse | void> => {
      if (!db) {
        return reply.code(503).send({ error: "database_unavailable" });
      }
      // Public (projects.md, slice 5): `/p/<id>` on Intuition must resolve for
      // anyone. A valid session adds the viewer fields.
      const viewer = await optionalViewer(request);
      const { id } = request.params as { id: string };
      const item = isUuid(id) ? await loadProject(db, id, viewer?.id) : null;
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
      const demo = parseDemoUrl(body.demoUrl);
      if (!demo.ok) {
        return reply.code(400).send({ error: "invalid_demo_url" });
      }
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

      if (await flagged([body.title, body.summary, body.bodyMarkdown, demo.url, body.coverAlt])) {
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
            demoUrl: demo.url,
            coverAlt: emptyToNull(body.coverAlt) ?? null,
            readmeImportedAt: body.readmeImported ? new Date() : null,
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
      const demo = parseDemoUrl(body.demoUrl);
      if (!demo.ok) {
        return reply.code(400).send({ error: "invalid_demo_url" });
      }
      const skillIds = body.skillIds ? [...new Set(body.skillIds)] : undefined;
      if (skillIds && !(await checkSkillIds(skillIds))) {
        return reply.code(404).send({ error: "skill_not_found" });
      }
      if (await flagged([body.title, body.summary, body.bodyMarkdown, demo.url, body.coverAlt])) {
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
            ...(body.demoUrl !== undefined ? { demoUrl: demo.url } : {}),
            ...(body.coverAlt !== undefined
              ? { coverAlt: emptyToNull(body.coverAlt) ?? null }
              : {}),
            ...(body.readmeImported ? { readmeImportedAt: new Date() } : {}),
            updatedAt: new Date(),
          })
          .where(eq(projects.id, project.id));
        if (
          body.githubRepoUrl !== undefined &&
          (emptyToNull(body.githubRepoUrl) ?? null) !== project.githubRepoUrl
        ) {
          await resetProjectRepository(tx, project.id);
        }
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

  async function activeVote(from: Reader, projectId: string, voterId: string) {
    const [row] = await from
      .select()
      .from(projectVotes)
      .where(
        and(
          eq(projectVotes.projectId, projectId),
          eq(projectVotes.voterId, voterId),
          isNull(projectVotes.revokedAt),
        ),
      )
      .limit(1);
    return row ?? null;
  }

  async function voteState(projectId: string, viewerId: string): Promise<ProjectVoteResponse> {
    const counts = await countProjectVotes(db!, [projectId]);
    const vouches = await countSkillVouches(db!, [projectId]);
    const own = await activeVote(db!, projectId, viewerId);
    const missing = own ? await missingFromVote(db!, own) : [];
    const signature = own ? await projectVoteSignature(db!, own.id) : null;
    return {
      voteCount: counts.get(projectId) ?? 0,
      viewerHasVoted: own !== null,
      ...(signature ? { viewerVoteSignature: signature } : {}),
      skillVouches: vouches.get(projectId) ?? [],
      viewerVouchedSkillIds: own ? await vouchedSkillIds(db!, own) : [],
      viewerVoteMissingIds: missing.map((one) => one.userId),
    };
  }

  /** Replaces the skills a vote vouches for. */
  async function setVoteSkills(tx: Tx, voteId: string, skillIds: string[]) {
    await tx.delete(projectVoteSkills).where(eq(projectVoteSkills.voteId, voteId));
    if (skillIds.length > 0) {
      await tx
        .insert(projectVoteSkills)
        .values(skillIds.map((skillId) => ({ voteId, skillId })));
    }
  }

  async function underVoteLimit(from: Reader, voterId: string): Promise<boolean> {
    const [recent] = await from
      .select({ value: count() })
      .from(projectVotes)
      .where(
        and(
          eq(projectVotes.voterId, voterId),
          gt(projectVotes.updatedAt, new Date(Date.now() - DAY_MS)),
        ),
      );
    return (recent?.value ?? 0) < PROJECT_VOTES_PER_DAY;
  }

  /** +1. Repeating it changes nothing and does not count against the limit. */
  app.put(
    "/projects/:id/vote",
    { preHandler: [app.authenticate] },
    async (request, reply): Promise<ProjectVoteResponse | void> => {
      const viewer = await viewerOrReply(request, reply);
      if (!viewer) return;
      const { id } = request.params as { id: string };
      const project = await findProject(id);
      if (!project) {
        return reply.code(404).send({ error: "project_not_found" });
      }
      if (project.ownerId === viewer.id) {
        return reply.code(400).send({ error: "self_vote" });
      }
      const parsed = projectVoteBodySchema.safeParse(request.body ?? {});
      if (!parsed.success) {
        return reply.code(400).send({ error: "invalid_body" });
      }
      const requested =
        parsed.data.skillIds ? [...new Set(parsed.data.skillIds)].sort() : undefined;
      if (requested && !(await areProjectSkills(db!, project.id, requested))) {
        return reply.code(400).send({ error: "skill_not_on_project" });
      }

      const refusal = await db!.transaction(async (tx) => {
        // Changing the team locks the same row (`project-team.ts`): nobody joins and
        // +1s at once, the +1 includes the team of this moment, and the project's
        // co-contributor claims are counted one +1 after the other.
        await tx
          .select({ id: projects.id })
          .from(projects)
          .where(eq(projects.id, project.id))
          .for("update");
        if (await isProjectContributor(tx, project.id, viewer.id)) return "self_vote" as const;

        const current = await activeVote(tx, project.id, viewer.id);
        const held = current ? await vouchedSkillIds(tx, current) : [];
        const skillIds = requested ?? held;
        const extend =
          current !== null &&
          parsed.data.includeTeam === true &&
          (await missingFromVote(tx, current)).length > 0;
        // Same +1, same skills (or none sent), same team: nothing changes, no action counted.
        if (current && !extend && held.join() === skillIds.join()) return null;
        if (!(await underVoteLimit(tx, viewer.id))) return "rate_limited" as const;

        const now = new Date();
        const [row] = await tx
          .insert(projectVotes)
          .values({ projectId: project.id, voterId: viewer.id })
          .onConflictDoUpdate({
            target: [projectVotes.projectId, projectVotes.voterId],
            set: { updatedAt: now, revokedAt: null },
          })
          .returning();
        // A withdrawn +1 took its skills with it: a new +1 starts from the request. Left
        // alone otherwise: a skill off the project keeps its row, and may come back.
        if (!current || requested) await setVoteSkills(tx, row!.id, requested ?? []);
        // A new +1 supports the whole team; an active one extends only when asked (slice 10).
        if (!current || extend) await includeTeam(tx, row!);
        await writeVoteEvent(tx, row!, skillIds);
        if (!current) {
          await syncProjectVotePosition(tx, {
            voteId: row!.id,
            voterId: viewer.id,
            project,
            voted: true,
          });
        }
        // One deposit per person the +1 supports, one claim per co-contributor (slice 11).
        if (!current || extend) await openVotePositions(tx, row!.id);
        if (current) return null;
        // The project's terms go on Intuition with its first +1 (ADR 0011 §2c).
        if (!project.termsPublishedAt) await enqueueProjectTerms(tx, project.id);
        return null;
      });
      if (refusal) {
        return reply.code(refusal === "self_vote" ? 400 : 429).send({ error: refusal });
      }
      return voteState(project.id, viewer.id);
    },
  );

  app.delete(
    "/projects/:id/vote",
    { preHandler: [app.authenticate] },
    async (request, reply) => {
      const viewer = await viewerOrReply(request, reply);
      if (!viewer) return;
      const { id } = request.params as { id: string };
      const project = await findProject(id);
      if (!project) {
        return reply.code(404).send({ error: "project_not_found" });
      }
      const current = await activeVote(db!, project.id, viewer.id);
      if (!current) {
        return reply.code(404).send({ error: "vote_not_found" });
      }
      if (!(await underVoteLimit(db!, viewer.id))) {
        return reply.code(429).send({ error: "rate_limited" });
      }
      await db!.transaction((tx) => withdrawVote(tx, project, current));
      return reply.code(204).send();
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
      const covers = await db!.transaction((tx) => softDeleteProject(tx, project.id));
      await releaseCovers(db!, request.log, project.id, covers);
      void reply.code(204);
      return;
    },
  );

  /**
   * "Recognised through their projects" (slices 7 and 10): distinct members
   * vouching for each skill, over owned and contributed projects. Public, like the +1s.
   */
  app.get(
    "/users/:id/project-skill-vouches",
    async (request, reply): Promise<UserProjectSkillVouchesResponse | void> => {
      if (!db) {
        return reply.code(503).send({ error: "database_unavailable" });
      }
      const { id } = request.params as { id: string };
      const user = isUuid(id) ? await loadUserById(db, id) : null;
      if (!user) {
        return reply.code(404).send({ error: "user_not_found" });
      }
      return { items: await countMemberVouches(db, user.id) };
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
      const viewer = await optionalViewer(request);
      // Owned, or contributed to (slice 9). Only the member sees those they joined
      // through a spot and are not credited for yet (slice 16).
      return {
        items: await loadProjects(db, {
          where: or(
            eq(projects.ownerId, user.id),
            inArray(
              projects.id,
              contributedProjectIds(db, user.id, { confirmed: viewer?.id !== user.id }),
            ),
          ),
        }),
      };
    },
  );
}
