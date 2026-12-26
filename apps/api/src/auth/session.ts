import type { FastifyReply, FastifyRequest } from "fastify";
import type { UserRole } from "@allaboard/types";
import type { AppDatabase } from "../db/client.js";
import { getJwtUser } from "../lib/auth-helpers.js";
import { loadUserFromJwtSub } from "../services/user-profile.js";

const COOKIE_NAME = "access_token";
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24;

export async function issueAuthToken(
  reply: FastifyReply,
  userId: string,
  role: UserRole,
): Promise<string> {
  const token = await reply.jwtSign(
    { sub: userId, role },
    { expiresIn: SESSION_MAX_AGE_SECONDS },
  );
  void reply.setCookie(COOKIE_NAME, token, {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
  return token;
}

/**
 * Checks the session token, then replaces its role claim with the role stored
 * in the database: a promotion or a demotion applies to the next request, not
 * to the next login. Use this, not `request.jwtVerify()`, where the role matters.
 *
 * Returns false when the token is missing, invalid or expired. A failed query
 * throws, so that it is not mistaken for a missing session.
 */
export async function verifySession(
  request: FastifyRequest,
  db: AppDatabase | null,
): Promise<boolean> {
  try {
    await request.jwtVerify();
  } catch {
    return false;
  }
  if (!db) return true;
  const { sub } = getJwtUser(request);
  const user = await loadUserFromJwtSub(db, sub);
  // No account left: keep no privilege from the token.
  request.user = { ...request.user, role: user?.role ?? "student" };
  return true;
}

export function clearAuthCookie(reply: FastifyReply): void {
  void reply.clearCookie(COOKIE_NAME, {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
  });
}
