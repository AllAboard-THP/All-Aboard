import type { FastifyReply } from "fastify";
import type { UserRole } from "@allaboard/types";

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

export function clearAuthCookie(reply: FastifyReply): void {
  void reply.clearCookie(COOKIE_NAME, {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
  });
}
