import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { jwtSecret } from "../../lib/auth-helpers.js";

/** Goes to GitHub and back: who asked, and where they return. */
export type GithubLinkState = { userId: string; codeVerifier: string; returnTo: string };

const TTL_MS = 10 * 60 * 1000;
/** Signed too: a state of the Google sign-in cannot be used here, nor the reverse. */
const PURPOSE = "github-link";

function sign(encoded: string): Buffer {
  return createHmac("sha256", jwtSecret()).update(`${PURPOSE}.${encoded}`).digest();
}

export function createGithubLinkState(state: GithubLinkState): string {
  const encoded = Buffer.from(
    JSON.stringify({ ...state, n: randomBytes(16).toString("base64url"), exp: Date.now() + TTL_MS }),
  ).toString("base64url");
  return `${encoded}.${sign(encoded).toString("base64url")}`;
}

export function readGithubLinkState(value: string | undefined): GithubLinkState | null {
  const [encoded, signature, ...rest] = value?.split(".") ?? [];
  if (!encoded || !signature || rest.length > 0) return null;
  const given = Buffer.from(signature, "base64url");
  const expected = sign(encoded);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  // Signed by this server: its shape is known.
  const state = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as GithubLinkState & {
    exp: number;
  };
  return state.exp > Date.now() ? state : null;
}

/** A path of the web app, or the profile. */
export function safeReturnTo(value: unknown, webAppUrl: string): string {
  const fallback = "/profile";
  if (typeof value !== "string" || value.length > 300 || !/^\/(?![/\\])/.test(value)) {
    return fallback;
  }
  try {
    const url = new URL(value, webAppUrl);
    return url.origin === new URL(webAppUrl).origin ? `${url.pathname}${url.search}` : fallback;
  } catch {
    return fallback;
  }
}
