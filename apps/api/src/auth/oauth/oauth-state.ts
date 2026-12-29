import {
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import { jwtSecret } from "../../lib/auth-helpers.js";

export type PkcePair = {
  codeVerifier: string;
  codeChallenge: string;
};

export function generatePkcePair(): PkcePair {
  const codeVerifier = randomBytes(32).toString("base64url");
  const codeChallenge = createHash("sha256")
    .update(codeVerifier)
    .digest("base64url");
  return { codeVerifier, codeChallenge };
}

/**
 * Who may come back with the state: the browser that started a sign-in, or the
 * member who connects Google from their profile.
 */
export type OAuthStateOwner = { browserNonce: string } | { linkUserId: string };

type OAuthStatePayload = {
  cv: string;
  n: string;
  exp: number;
  /** Sign-in: hash of the nonce that the browser keeps in a cookie. */
  bh?: string;
  /** Connection from the profile: the member. */
  uid?: string;
};

export const STATE_TTL_SECONDS = 10 * 60;

export function createBrowserNonce(): string {
  return randomBytes(32).toString("base64url");
}

function hashNonce(nonce: string): Buffer {
  return createHash("sha256").update(nonce).digest();
}

export function createOAuthState(
  codeVerifier: string,
  owner: OAuthStateOwner,
): string {
  const payload: OAuthStatePayload = {
    cv: codeVerifier,
    n: randomBytes(16).toString("base64url"),
    exp: Date.now() + STATE_TTL_SECONDS * 1000,
    ...("linkUserId" in owner
      ? { uid: owner.linkUserId }
      : { bh: hashNonce(owner.browserNonce).toString("base64url") }),
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const sig = createHmac("sha256", jwtSecret())
    .update(encoded)
    .digest("base64url");
  return `${encoded}.${sig}`;
}

export type ParsedOAuthState = {
  codeVerifier: string;
  browserHash?: string;
  linkUserId?: string;
};

export function parseOAuthState(state: string): ParsedOAuthState | null {
  const dot = state.lastIndexOf(".");
  if (dot <= 0) return null;
  const encoded = state.slice(0, dot);
  const sig = state.slice(dot + 1);
  const expected = createHmac("sha256", jwtSecret())
    .update(encoded)
    .digest("base64url");
  if (sig.length !== expected.length) return null;
  if (!timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) {
    return null;
  }
  try {
    const payload = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8"),
    ) as OAuthStatePayload;
    if (
      typeof payload.cv !== "string" ||
      typeof payload.exp !== "number" ||
      payload.exp < Date.now()
    ) {
      return null;
    }
    return {
      codeVerifier: payload.cv,
      browserHash: payload.bh,
      linkUserId: payload.uid,
    };
  } catch {
    return null;
  }
}

/** Whether the browser that comes back is the one that started the sign-in. */
export function isSameBrowser(
  state: ParsedOAuthState,
  nonce: string | undefined,
): boolean {
  if (!state.browserHash || !nonce) return false;
  const expected = Buffer.from(state.browserHash, "base64url");
  const given = hashNonce(nonce);
  return expected.length === given.length && timingSafeEqual(expected, given);
}
