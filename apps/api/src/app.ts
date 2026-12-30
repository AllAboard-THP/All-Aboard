import "./fastify-augmentation.js";
import Fastify, {
  type FastifyError,
  type FastifyReply,
  type FastifyRequest,
} from "fastify";
import cookie from "@fastify/cookie";
import cors from "@fastify/cors";
import fastifyStatic from "@fastify/static";
import multipart from "@fastify/multipart";
import jwt from "@fastify/jwt";
import type pg from "pg";
import { createDb, createPool } from "./db/client.js";
import type { AppDatabase } from "./db/client.js";
import {
  createAgentModerationEvaluator,
  type EvaluateModerationFn,
} from "./agent/moderation.js";
import {
  createProjectSuggester,
  type ProjectSuggester,
} from "./agent/project-suggestion.js";
import {
  createAgentRoutingEvaluator,
  type EvaluateRoutingFn,
} from "./agent/routing.js";
import { SESSION_MAX_AGE_SECONDS, verifySession } from "./auth/session.js";
import { jwtSecret } from "./lib/auth-helpers.js";
import {
  assertMessageMediaStorageReady,
  ensureMessageMediaStorageDir,
  getMessageMediaStorageDir,
  getMessageMediaStorageMode,
} from "./lib/media-storage/index.js";
import { MESSAGE_MEDIA_MAX_BYTES } from "./services/message-media-upload-rules.js";
import { getCertificationPublisherStatus } from "./intuition/publisher-status.js";
import { registerOpenApiDocs } from "./openapi.js";
import { registerAdminRoutes } from "./routes/admin.js";
import { registerAuthRoutes } from "./routes/auth.js";
import { registerCertificationRoutes } from "./routes/certifications.js";
import { registerResourceVoteRoutes } from "./routes/resource-votes.js";
import {
  registerMemberAccountRoutes,
  type MemberSigningDepsFactory,
} from "./routes/member-accounts.js";
import { getMemberAccountsStatus } from "./intuition/member-accounts/index.js";
import { registerMissionAlertRoutes } from "./routes/mission-alerts.js";
import { registerMissionInvitationRoutes } from "./routes/mission-invitations.js";
import { registerMissionRoutes } from "./routes/missions.js";
import { registerProjectRoutes } from "./routes/projects.js";
import { registerGoogleOAuthRoutes } from "./auth/oauth/google-routes.js";
import { registerGithubAccountRoutes } from "./routes/github-account.js";
import { registerProjectCoverRoutes } from "./routes/project-cover.js";
import { registerProjectReportRoutes } from "./routes/project-reports.js";
import { registerProjectSpotRoutes } from "./routes/project-spots.js";
import { registerProjectSuggestionRoutes } from "./routes/project-suggestions.js";
import { registerProjectUpdateRoutes } from "./routes/project-updates.js";
import { registerProjectTeamRoutes } from "./routes/project-team.js";
import type { GithubFetch } from "./lib/github-readme.js";
import { registerFeedRoutes } from "./routes/feed.js";
import { registerHelpRequestRoutes } from "./routes/help-requests.js";
import { registerHelpfulResponseRoutes } from "./routes/helpful-response.js";
import { registerLegalRoutes } from "./routes/legal.js";
import { registerMeRoutes } from "./routes/me.js";
import { registerConnectionRoutes } from "./routes/connections.js";
import { registerConversationRoutes } from "./routes/conversations.js";
import { registerConversationWsRoutes } from "./routes/conversations-ws.js";
import { registerMessageAnnotationRoutes } from "./routes/message-annotations.js";
import { registerChatSafetyRoutes } from "./routes/chat-safety.js";
import { registerPushRoutes } from "./routes/push.js";
import { registerMentorRoutes } from "./routes/mentor.js";
import { registerResourceRoutes } from "./routes/resources.js";
import { registerSocialRoutes } from "./routes/social.js";
import { registerSubjectRequestRoutes } from "./routes/subject-requests.js";
import { registerSubjectRoutes } from "./routes/subjects.js";
import { registerSuggestTagsRoutes } from "./routes/suggest-tags.js";
import { registerPasskeyRoutes } from "./routes/passkey.js";
import { registerUserRoutes } from "./routes/users.js";
import { registerAvatarRoutes } from "./routes/avatar.js";
import type { SuggestTagsFn } from "./agent/tag-suggestion.js";

export type BuildAppOptions = {
  pool?: pg.Pool | null;
  /** Injecté en tests (#68) ; défaut : client HTTP vers `AGENT_URL` + fallback. */
  evaluateRouting?: EvaluateRoutingFn;
  /** Injecté en tests ; défaut : proxy `POST /moderation/evaluate` + fallback conservateur. */
  evaluateModeration?: EvaluateModerationFn;
  suggestTags?: SuggestTagsFn;
  /** Injected in tests: the Agent, for the AI help of the project form. */
  projectSuggester?: ProjectSuggester;
  /** Injected in tests: chain, bundler and paymaster of the signing flow (#213). */
  memberSigning?: MemberSigningDepsFactory;
  /** Injected in tests: calls to GitHub (README import, verified repositories). */
  githubFetch?: GithubFetch;
};

export async function buildApp(options?: BuildAppOptions) {
  const pool =
    options?.pool !== undefined ? options.pool : createPool();
  const db: AppDatabase | null = pool ? createDb(pool) : null;
  const evaluateRouting =
    options?.evaluateRouting ?? createAgentRoutingEvaluator();
  const evaluateModeration =
    options?.evaluateModeration ?? createAgentModerationEvaluator();
  const suggestTags = options?.suggestTags;

  const app = Fastify({ logger: false });

  // An unexpected error can carry SQL and its parameters (Drizzle puts both in
  // the message): it goes to the server log, never to the caller. Fastify and
  // its plugins set `statusCode` on the 4xx errors they raise (bad JSON, file
  // too large...): those keep Fastify's own answer.
  app.setErrorHandler<FastifyError>((error, request, reply) => {
    const status = error.statusCode ?? 500;
    if (status >= 400 && status < 500) {
      reply.send(error);
      return;
    }
    // The route pattern, not the URL: a query string can hold a token.
    console.error(
      `api: ${request.method} ${request.routeOptions.url ?? "(no route)"} failed`,
      error,
    );
    reply.code(500).send({ error: "internal_error" });
  });

  await registerOpenApiDocs(app);

  const corsOrigins = process.env.CORS_ALLOWED_ORIGINS?.split(",")
    .map((o) => o.trim())
    .filter((o) => o.length > 0);

  if (corsOrigins && corsOrigins.length > 0) {
    void app.register(cors, {
      origin: corsOrigins,
      credentials: true,
    });
  }

  void app.register(cookie);
  void app.register(jwt, {
    secret: jwtSecret(),
    // Also enforce the cookie lifetime for sessions issued before we set exp.
    verify: { maxAge: SESSION_MAX_AGE_SECONDS },
  });

  await app.register(multipart, {
    limits: {
      fileSize: MESSAGE_MEDIA_MAX_BYTES,
      files: 1,
    },
  });

  app.decorate(
    "authenticate",
    async function authenticate(
      request: FastifyRequest,
      reply: FastifyReply,
    ) {
      if (!(await verifySession(request, db))) {
        await reply.code(401).send({ error: "unauthorized" });
      }
    },
  );

  // Public: says whether the certification publisher runs and if its wallet
  // needs topping up, without the address or the amount (admin route for those).
  app.get("/health", async () => {
    const publisher = getCertificationPublisherStatus();
    const accounts = getMemberAccountsStatus();
    return {
      status: "ok" as const,
      certificationPublisher: publisher.state,
      ...(publisher.state === "on" && publisher.lowBalance !== null
        ? { lowBalance: publisher.lowBalance }
        : {}),
      // Public on purpose: Alto's container healthcheck reads `bundler` and
      // `stuckOpSubmittedAt` (infra/docker/alto-healthcheck.mjs). No amounts.
      memberAccounts:
        accounts.state === "off" ?
          ("off" as const)
        : {
            bundler: accounts.bundler.state,
            pending: accounts.bundler.pending,
            stuckOpSubmittedAt: accounts.bundler.stuckOpSubmittedAt,
            lowExecutorBalance: accounts.lowExecutorBalance,
            lowPaymasterDeposit: accounts.lowPaymasterDeposit,
          },
    };
  });

  registerFeedRoutes(app, db);
  registerSubjectRoutes(app, db);
  registerHelpRequestRoutes(app, db, evaluateRouting, evaluateModeration);
  registerHelpfulResponseRoutes(app, db);
  registerSuggestTagsRoutes(app, db, suggestTags);
  registerSocialRoutes(app, db);
  registerMeRoutes(app, db);
  registerAuthRoutes(app, db);
  registerGoogleOAuthRoutes(app, db);
  registerPasskeyRoutes(app, db);
  registerUserRoutes(app, db);
  registerCertificationRoutes(app, db, evaluateModeration);
  registerResourceVoteRoutes(app, db, evaluateModeration);
  registerMemberAccountRoutes(app, db, options?.memberSigning);
  registerMissionRoutes(app, db, evaluateModeration);
  registerMissionAlertRoutes(app, db);
  registerMissionInvitationRoutes(app, db);
  registerProjectRoutes(app, db, evaluateModeration, {
    githubFetch: options?.githubFetch,
  });
  registerProjectSuggestionRoutes(
    app,
    db,
    options?.projectSuggester ?? createProjectSuggester(),
  );
  registerProjectTeamRoutes(app, db);
  registerProjectSpotRoutes(app, db, evaluateModeration);
  registerProjectUpdateRoutes(app, db, evaluateModeration);
  registerProjectReportRoutes(app, db);
  registerProjectCoverRoutes(app, db);
  registerGithubAccountRoutes(app, db, { githubFetch: options?.githubFetch });
  assertMessageMediaStorageReady();
  if (getMessageMediaStorageMode() === "local") {
    await ensureMessageMediaStorageDir();
    await app.register(fastifyStatic, {
      root: getMessageMediaStorageDir(),
      prefix: "/uploads/messages/",
      decorateReply: false,
      // #241 lot 3: PDFs download instead of rendering in the API origin.
      setHeaders: (res, filePath) => {
        res.setHeader("X-Content-Type-Options", "nosniff");
        if (filePath.endsWith(".pdf")) {
          res.setHeader("Content-Disposition", "attachment");
        }
      },
    });
  }
  await registerAvatarRoutes(app, db);
  registerLegalRoutes(app, db);
  registerResourceRoutes(app, db);
  registerSubjectRequestRoutes(app, db);
  registerMentorRoutes(app, db);
  registerConversationRoutes(app, db);
  registerConnectionRoutes(app, db, evaluateModeration);
  registerMessageAnnotationRoutes(app, db);
  registerChatSafetyRoutes(app, db);
  registerPushRoutes(app, db);
  await registerConversationWsRoutes(app, db);
  registerAdminRoutes(app, db);

  return app;
}
