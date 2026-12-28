/**
 * AI help for the project form (Docs/product/projects.md, slice 20): a summary and
 * skills proposed from the description. Nothing is saved: the member reads them,
 * then publishes, and the moderation applies as to any text.
 */
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { asc, eq } from "drizzle-orm";
import type {
  ProjectSuggestionsAvailabilityResponse,
  SuggestProjectResponse,
} from "@allaboard/types";
import type { ProjectSuggester } from "../agent/project-suggestion.js";
import type { AppDatabase } from "../db/client.js";
import { skills } from "../db/schema.js";
import {
  getJwtUser,
  resolveAuthenticatedUser,
  type AuthenticatedUser,
} from "../lib/auth-helpers.js";
import { createRollingLimit } from "../lib/rolling-limit.js";
import { PROJECT_SUMMARY_MAX, suggestProjectBodySchema } from "../lib/schemas.js";

/** Suggestions one member can ask for in a rolling 24 hours. */
export const PROJECT_SUGGESTIONS_PER_DAY = 10;
/** For the whole site: keeps the cost around half a dollar a day. */
export const PROJECT_SUGGESTIONS_PER_DAY_SITE = 500;

const DAY_MS = 24 * 60 * 60 * 1000;
/** As many as a project can have. */
const SKILLS_MAX = 10;

/** A summary with an address is refused. Same rule in the Agent (`project-suggest.ts`). */
const WEB_ADDRESS_RE =
  /:\/\/|\bwww\.|\b[\w-]+\.(?:com|org|net|fr|eu|info|xyz)\b(?<!\basp\.net)|\b[\w-]+\.(?:io|dev|app|ai|co|me)\/\w/i;

export function registerProjectSuggestionRoutes(
  app: FastifyInstance,
  db: AppDatabase | null,
  suggester: ProjectSuggester,
) {
  const authenticated = { preHandler: [app.authenticate] };
  const memberAllowed = createRollingLimit(PROJECT_SUGGESTIONS_PER_DAY, DAY_MS);
  const siteAllowed = createRollingLimit(PROJECT_SUGGESTIONS_PER_DAY_SITE, DAY_MS);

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

  app.get(
    "/projects/suggestions",
    authenticated,
    async (request, reply): Promise<ProjectSuggestionsAvailabilityResponse | void> => {
      if (!(await viewerOrReply(request, reply))) return;
      return { available: await suggester.available() };
    },
  );

  app.post(
    "/projects/suggestions",
    authenticated,
    async (request, reply): Promise<SuggestProjectResponse | void> => {
      const viewer = await viewerOrReply(request, reply);
      if (!viewer) return;
      const parsed = suggestProjectBodySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: "invalid_body" });
      }
      const unavailable = () => reply.code(503).send({ error: "suggestions_unavailable" });
      if (!(await suggester.available())) return unavailable();
      // The member first: a refused member takes nothing from the others.
      if (!memberAllowed(viewer.id) || !siteAllowed("site")) {
        return reply.code(429).send({ error: "rate_limited" });
      }

      const catalogue = await db!
        .select({ id: skills.id, slug: skills.slug, label: skills.label })
        .from(skills)
        .where(eq(skills.active, true))
        .orderBy(asc(skills.slug));
      const suggestion = await suggester.suggest({
        ...parsed.data,
        skills: catalogue.map(({ slug, label }) => ({ slug, label })),
      });
      if (!suggestion) return unavailable();

      // The Agent checked all this: its answer comes from a text anyone can write.
      const summary = suggestion.summary?.trim() || null;
      if (summary && (summary.length > PROJECT_SUMMARY_MAX || WEB_ADDRESS_RE.test(summary))) {
        return unavailable();
      }
      const idBySlug = new Map(catalogue.map(({ id, slug }) => [slug, id]));
      const skillIds = [...new Set(suggestion.skills)]
        .flatMap((slug) => idBySlug.get(slug) ?? [])
        .slice(0, SKILLS_MAX);
      return { summary, skillIds };
    },
  );
}
