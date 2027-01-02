import { describe, expect, it } from "vitest";
import {
  createBrowserNonce,
  createOAuthState,
  generatePkcePair,
  isSameBrowser,
  parseOAuthState,
} from "./oauth-state.js";

describe("oauth-state", () => {
  it("round-trips PKCE verifier through signed state", () => {
    const { codeVerifier, codeChallenge } = generatePkcePair();
    expect(codeVerifier.length).toBeGreaterThan(20);
    expect(codeChallenge).not.toBe(codeVerifier);

    const browserNonce = createBrowserNonce();
    const parsed = parseOAuthState(createOAuthState(codeVerifier, { browserNonce }));
    expect(parsed?.codeVerifier).toBe(codeVerifier);
    expect(parsed?.linkUserId).toBeUndefined();
    expect(parseOAuthState(createOAuthState(codeVerifier, { linkUserId: "user-1" }))).toEqual({
      codeVerifier,
      linkUserId: "user-1",
    });
  });

  it("recognises only the browser that started the sign-in", () => {
    const browserNonce = createBrowserNonce();
    const state = createOAuthState("verifier", { browserNonce });
    const parsed = parseOAuthState(state)!;
    expect(isSameBrowser(parsed, browserNonce)).toBe(true);
    for (const other of [undefined, "", createBrowserNonce(), parsed.browserHash]) {
      expect(isSameBrowser(parsed, other)).toBe(false);
    }
    // The state goes through Google and the address bar: it must not give the nonce.
    expect(Buffer.from(state.split(".")[0]!, "base64url").toString()).not.toContain(browserNonce);

    const link = parseOAuthState(createOAuthState("verifier", { linkUserId: "user-1" }))!;
    expect(isSameBrowser(link, browserNonce)).toBe(false);
  });

  it("rejects tampered state", () => {
    const { codeVerifier } = generatePkcePair();
    const state = createOAuthState(codeVerifier, { browserNonce: createBrowserNonce() });
    expect(parseOAuthState(`${state}x`)).toBeNull();
    expect(parseOAuthState("not.valid")).toBeNull();
  });
});
