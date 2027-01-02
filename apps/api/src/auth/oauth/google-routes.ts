import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type {
  GoogleAccountResponse,
  GoogleConfigResponse,
  GoogleLinkResult,
} from "@allaboard/types";
import type { AppDatabase } from "../../db/client.js";
import { getJwtUser, resolveAuthenticatedUser } from "../../lib/auth-helpers.js";
import { issueAuthToken } from "../session.js";
import {
  buildGoogleAuthorizationUrl,
  exchangeGoogleAuthorizationCode,
  fetchGoogleUserProfile,
} from "./google-client.js";
import {
  getGoogleOAuthConfig,
  isGoogleOAuthConfigured,
  type GoogleOAuthConfig,
} from "./google-config.js";
import {
  connectGoogleAccount,
  linkGoogleUser,
  readGoogleAccount,
} from "./link-user.js";
import {
  createBrowserNonce,
  createOAuthState,
  generatePkcePair,
  isSameBrowser,
  parseOAuthState,
  STATE_TTL_SECONDS,
} from "./oauth-state.js";
import {
  buildGoogleAccountExistsRedirectUrl,
  buildGoogleLinkRedirectUrl,
  buildOAuthErrorRedirectUrl,
  buildPostOAuthRedirectUrl,
} from "./post-login-redirect.js";

/** Proof that the browser that comes back from Google is the one that left. */
const BROWSER_COOKIE = "google_oauth";

/** Sent to the callback only. Lax, because the person comes back from Google's site. */
function browserCookieOptions(config: GoogleOAuthConfig) {
  return {
    path: new URL(config.callbackUrl).pathname,
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
  } as const;
}

export function registerGoogleOAuthRoutes(
  app: FastifyInstance,
  db: AppDatabase | null,
) {
  // Public: the sign-up page shows its Google button only when this says so.
  app.get(
    "/auth/google/config",
    async (): Promise<GoogleConfigResponse> => ({ configured: isGoogleOAuthConfigured() }),
  );

  app.get("/auth/google", async (_request, reply) => {
    const config = getGoogleOAuthConfig();
    if (!config) {
      return reply.code(503).send({ error: "oauth_not_configured" });
    }

    const { codeVerifier, codeChallenge } = generatePkcePair();
    const browserNonce = createBrowserNonce();
    const state = createOAuthState(codeVerifier, { browserNonce });
    const url = buildGoogleAuthorizationUrl(config, state, codeChallenge);
    void reply.setCookie(BROWSER_COOKIE, browserNonce, {
      ...browserCookieOptions(config),
      maxAge: STATE_TTL_SECONDS,
    });
    return reply.redirect(url);
  });

  app.get("/auth/google/callback", async (request, reply) => {
    const config = getGoogleOAuthConfig();
    if (!config) {
      return reply.code(503).send({ error: "oauth_not_configured" });
    }
    if (!db) {
      return reply.redirect(buildOAuthErrorRedirectUrl(config.webAppUrl));
    }

    const query = request.query as {
      code?: string;
      state?: string;
      error?: string;
    };
    const parsedState = query.state ? parseOAuthState(query.state) : null;
    if (parsedState?.linkUserId) {
      return finishGoogleLink(request, reply, db, config, query, {
        codeVerifier: parsedState.codeVerifier,
        userId: parsedState.linkUserId,
      });
    }

    // Otherwise someone could send their own state and code to another person,
    // who would be signed in to an account that is not theirs.
    if (!parsedState || !isSameBrowser(parsedState, request.cookies[BROWSER_COOKIE])) {
      return reply.redirect(buildOAuthErrorRedirectUrl(config.webAppUrl));
    }
    void reply.clearCookie(BROWSER_COOKIE, browserCookieOptions(config));

    if (query.error || !query.code) {
      return reply.redirect(buildOAuthErrorRedirectUrl(config.webAppUrl));
    }

    const tokenResult = await exchangeGoogleAuthorizationCode(
      config,
      query.code,
      parsedState.codeVerifier,
    );
    if (tokenResult === "token_exchange_failed") {
      return reply.redirect(buildOAuthErrorRedirectUrl(config.webAppUrl));
    }

    const profile = await fetchGoogleUserProfile(tokenResult.accessToken);
    if (profile === "profile_fetch_failed") {
      return reply.redirect(buildOAuthErrorRedirectUrl(config.webAppUrl));
    }

    const linked = await linkGoogleUser(db, profile);
    if (linked === "account_exists") {
      return reply.redirect(
        buildGoogleAccountExistsRedirectUrl(config.webAppUrl),
      );
    }
    if (linked === "email_not_verified" || linked === "database_unavailable") {
      return reply.redirect(buildOAuthErrorRedirectUrl(config.webAppUrl));
    }

    await issueAuthToken(reply, linked.userId, linked.role);
    const redirectUrl = buildPostOAuthRedirectUrl(
      config.webAppUrl,
      linked.cguAcceptedAt,
    );
    return reply.redirect(redirectUrl);
  });

  app.get(
    "/me/google",
    { preHandler: [app.authenticate] },
    async (request, reply): Promise<GoogleAccountResponse | void> => {
      if (!db) {
        return reply.code(503).send({ error: "database_unavailable" });
      }
      const viewer = await sessionUser(request, db);
      if (!viewer) return reply.code(401).send({ error: "unauthorized" });
      const account = await readGoogleAccount(db, viewer.id);
      return {
        configured: isGoogleOAuthConfigured(),
        account: account && {
          email: account.email,
          linkedAt: account.linkedAt.toISOString(),
        },
      };
    },
  );

  /** Same Google callback as the sign-in: only the signed state differs. */
  app.get(
    "/me/google/connect",
    { preHandler: [app.authenticate] },
    async (request, reply) => {
      const config = getGoogleOAuthConfig();
      if (!config) {
        return reply.code(503).send({ error: "oauth_not_configured" });
      }
      if (!db) {
        return reply.code(503).send({ error: "database_unavailable" });
      }
      const viewer = await sessionUser(request, db);
      if (!viewer) return reply.code(401).send({ error: "unauthorized" });
      const { codeVerifier, codeChallenge } = generatePkcePair();
      const state = createOAuthState(codeVerifier, { linkUserId: viewer.id });
      return reply.redirect(
        buildGoogleAuthorizationUrl(config, state, codeChallenge),
      );
    },
  );
}

function sessionUser(request: FastifyRequest, db: AppDatabase) {
  const { sub, role } = getJwtUser(request);
  return resolveAuthenticatedUser(db, sub, role);
}

/** Back from Google for a member who asked to connect it from their profile. */
async function finishGoogleLink(
  request: FastifyRequest,
  reply: FastifyReply,
  db: AppDatabase,
  config: GoogleOAuthConfig,
  query: { code?: string; error?: string },
  link: { codeVerifier: string; userId: string },
) {
  const back = (result: GoogleLinkResult) =>
    reply.redirect(buildGoogleLinkRedirectUrl(config.webAppUrl, result));

  // The session that comes back must be the one that left: otherwise someone
  // could be sent here to give their Google account to another member.
  try {
    await request.jwtVerify();
  } catch {
    return back("failed");
  }
  const viewer = await sessionUser(request, db);
  if (viewer?.id !== link.userId) return back("failed");
  if (query.error === "access_denied") return back("denied");
  if (query.error || !query.code) return back("failed");

  const token = await exchangeGoogleAuthorizationCode(
    config,
    query.code,
    link.codeVerifier,
  );
  if (token === "token_exchange_failed") return back("failed");
  const profile = await fetchGoogleUserProfile(token.accessToken);
  if (profile === "profile_fetch_failed") return back("failed");
  return back(await connectGoogleAccount(db, viewer.id, profile));
}

export { isGoogleOAuthConfigured };
