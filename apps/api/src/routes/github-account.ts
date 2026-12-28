/**
 * GitHub account of a member (Docs/product/projects.md, slices 14 and 15). It proves
 * their link with a repository and is not a way to sign in.
 */
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { and, eq, isNull, TransactionRollbackError } from "drizzle-orm";
import { z } from "zod";
import type { GithubAccountResponse, GithubLinkResult, ProjectResponse } from "@allaboard/types";
import {
  createGithubLinkState,
  readGithubLinkState,
  safeReturnTo,
} from "../auth/oauth/github-link-state.js";
import { generatePkcePair } from "../auth/oauth/oauth-state.js";
import { isUuid } from "../auth/passkey/config.js";
import type { AppDatabase } from "../db/client.js";
import { githubAccounts, projectRepoProofs, projects } from "../db/schema.js";
import { getJwtUser, resolveAuthenticatedUser } from "../lib/auth-helpers.js";
import { createGithubClient, getGithubConfig } from "../lib/github-api.js";
import type { GithubFetch } from "../lib/github-readme.js";
import { isProjectContributor } from "../lib/project-team.js";
import { loadProject } from "../lib/projects-query.js";
import { createRollingLimit } from "../lib/rolling-limit.js";
import { checkProjectNow, queueMemberProjects } from "../services/project-repo-check.js";

/** "Check again" and connections of one member in a rolling hour. */
export const REPO_CHECKS_PER_HOUR = 10;
const HOUR_MS = 60 * 60 * 1000;

const updateBodySchema = z.object({ showOnProfile: z.boolean() }).strict();

export function registerGithubAccountRoutes(
  app: FastifyInstance,
  db: AppDatabase | null,
  options: { githubFetch?: GithubFetch } = {},
) {
  const checkAllowed = createRollingLimit(REPO_CHECKS_PER_HOUR, HOUR_MS);
  const connectAllowed = createRollingLimit(REPO_CHECKS_PER_HOUR, HOUR_MS);

  async function viewerOrReply(request: FastifyRequest, reply: FastifyReply) {
    if (!db) {
      void reply.code(503).send({ error: "database_unavailable" });
      return null;
    }
    const jwtUser = getJwtUser(request);
    const viewer = await resolveAuthenticatedUser(db, jwtUser.sub, jwtUser.role);
    if (!viewer) void reply.code(401).send({ error: "unauthorized" });
    return viewer;
  }

  async function readAccount(userId: string): Promise<GithubAccountResponse["account"]> {
    const [row] = await db!
      .select()
      .from(githubAccounts)
      .where(eq(githubAccounts.userId, userId));
    return row ?
        {
          login: row.login,
          showOnProfile: row.showOnProfile,
          linkedAt: row.linkedAt.toISOString(),
        }
      : null;
  }

  app.get(
    "/me/github",
    { preHandler: [app.authenticate] },
    async (request, reply): Promise<GithubAccountResponse | void> => {
      const viewer = await viewerOrReply(request, reply);
      if (!viewer) return;
      return {
        configured: getGithubConfig() !== null,
        account: await readAccount(viewer.id),
      };
    },
  );

  app.get("/me/github/connect", { preHandler: [app.authenticate] }, async (request, reply) => {
    const viewer = await viewerOrReply(request, reply);
    if (!viewer) return reply;
    const config = getGithubConfig();
    if (!config) return reply.code(503).send({ error: "github_not_configured" });
    if (!connectAllowed(viewer.id)) return reply.code(429).send({ error: "rate_limited" });
    const { codeVerifier, codeChallenge } = generatePkcePair();
    const state = createGithubLinkState({
      userId: viewer.id,
      codeVerifier,
      returnTo: safeReturnTo((request.query as { returnTo?: unknown }).returnTo, config.webAppUrl),
    });
    return reply.redirect(createGithubClient(config).authorizeUrl(state, codeChallenge));
  });

  /** Back from GitHub: always a redirect, there is a person behind. */
  app.get("/me/github/callback", async (request, reply) => {
    const config = getGithubConfig();
    if (!config || !db) return reply.code(503).send({ error: "github_not_configured" });
    const query = request.query as { code?: string; state?: string; error?: string };
    const state = readGithubLinkState(query.state);
    const back = (result: GithubLinkResult) => {
      const url = new URL(state?.returnTo ?? "/profile", config.webAppUrl);
      url.searchParams.set("github", result);
      return reply.redirect(url.toString());
    };
    if (!state) return back("failed");
    // The session that comes back must be the one that left: otherwise someone
    // could be sent here to receive another person's GitHub account.
    try {
      await request.jwtVerify();
    } catch {
      return back("failed");
    }
    const jwtUser = getJwtUser(request);
    const viewer = await resolveAuthenticatedUser(db, jwtUser.sub, jwtUser.role);
    if (viewer?.id !== state.userId) return back("failed");
    if (query.error === "access_denied") return back("denied");
    if (!query.code) return back("failed");

    const client = createGithubClient(config, options.githubFetch);
    const token = await client.exchangeCode(query.code, state.codeVerifier);
    if (!token) return back("failed");
    const account = await client.readAccount(token);
    if (!(await client.deleteAuthorization(token))) {
      // Without scope, it reads nothing private. Never log the token.
      console.warn("github: authorization not deleted after linking");
    }
    if (!account) return back("failed");

    const linked = await db.transaction(async (tx) => {
      const [current] = await tx
        .select()
        .from(githubAccounts)
        .where(eq(githubAccounts.userId, viewer.id))
        .for("update");
      if (current && current.githubId !== account.id) {
        // Another account: what the first one proved does not hold.
        await tx.delete(githubAccounts).where(eq(githubAccounts.userId, viewer.id));
        await tx.delete(projectRepoProofs).where(eq(projectRepoProofs.userId, viewer.id));
      }
      const [row] = await tx
        .insert(githubAccounts)
        .values({ userId: viewer.id, githubId: account.id, login: account.login })
        // One member per GitHub account: the unique id decides.
        .onConflictDoNothing()
        .returning();
      if (!row) {
        const [mine] = await tx
          .update(githubAccounts)
          .set({ login: account.login })
          .where(
            and(eq(githubAccounts.userId, viewer.id), eq(githubAccounts.githubId, account.id)),
          )
          .returning();
        // It belongs to someone else: the member keeps what they had.
        if (!mine) tx.rollback();
      }
      await queueMemberProjects(tx, viewer.id);
      return true;
    }).catch((error: unknown) => {
      if (error instanceof TransactionRollbackError) return false;
      throw error;
    });
    return back(linked ? "linked" : "already_linked");
  });

  app.patch(
    "/me/github",
    { preHandler: [app.authenticate] },
    async (request, reply): Promise<GithubAccountResponse | void> => {
      const viewer = await viewerOrReply(request, reply);
      if (!viewer) return;
      const parsed = updateBodySchema.safeParse(request.body);
      if (!parsed.success) return reply.code(400).send({ error: "invalid_body" });
      const [row] = await db!
        .update(githubAccounts)
        .set({ showOnProfile: parsed.data.showOnProfile })
        .where(eq(githubAccounts.userId, viewer.id))
        .returning({ id: githubAccounts.userId });
      if (!row) return reply.code(404).send({ error: "github_not_linked" });
      return { configured: getGithubConfig() !== null, account: await readAccount(viewer.id) };
    },
  );

  /** Works without the OAuth app too: a member can always take their data back. */
  app.delete("/me/github", { preHandler: [app.authenticate] }, async (request, reply) => {
    const viewer = await viewerOrReply(request, reply);
    if (!viewer) return reply;
    await db!.transaction(async (tx) => {
      await tx.delete(githubAccounts).where(eq(githubAccounts.userId, viewer.id));
      await tx.delete(projectRepoProofs).where(eq(projectRepoProofs.userId, viewer.id));
    });
    return reply.code(204).send();
  });

  /** "Check again", for the owner and the co-contributors: it checks the whole team. */
  app.post(
    "/projects/:id/repository/check",
    { preHandler: [app.authenticate] },
    async (request, reply): Promise<ProjectResponse | void> => {
      const viewer = await viewerOrReply(request, reply);
      if (!viewer) return;
      const config = getGithubConfig();
      if (!config) return reply.code(503).send({ error: "github_not_configured" });
      const { id } = request.params as { id: string };
      const [project] =
        isUuid(id) ?
          await db!
            .select({ ownerId: projects.ownerId })
            .from(projects)
            .where(and(eq(projects.id, id), isNull(projects.deletedAt)))
        : [];
      if (!project) return reply.code(404).send({ error: "project_not_found" });
      if (project.ownerId !== viewer.id && !(await isProjectContributor(db!, id, viewer.id))) {
        return reply.code(403).send({ error: "forbidden" });
      }
      if (!checkAllowed(viewer.id)) return reply.code(429).send({ error: "rate_limited" });
      const outcome = await checkProjectNow(
        db!,
        createGithubClient(config, options.githubFetch),
        id,
      );
      if (outcome === "not_linked") {
        return reply.code(404).send({ error: "repository_not_linked" });
      }
      if (outcome !== "checked") return reply.code(502).send({ error: "github_unavailable" });
      return { item: (await loadProject(db!, id, viewer.id))! };
    },
  );
}
