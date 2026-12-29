import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createGithubLinkState,
  readGithubLinkState,
  safeReturnTo,
} from "../auth/oauth/github-link-state";
import { createOAuthState, parseOAuthState } from "../auth/oauth/oauth-state";
import { nextProof } from "../services/project-repo-check";
import { createGithubClient, getGithubConfig, githubReadAuthorization, lastPage } from "./github-api";

const ENV = {
  GITHUB_CLIENT_ID: "id",
  GITHUB_CLIENT_SECRET: "secret",
  OAUTH_GITHUB_CALLBACK_URL: "https://web.test/api/me/github/callback",
  WEB_APP_URL: "https://web.test",
};
function configure(values: Record<string, string> = ENV) {
  for (const name of [...Object.keys(ENV), "GITHUB_TOKEN", "GITHUB_FAKE_URL"]) {
    vi.stubEnv(name, values[name] ?? "");
  }
}
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("GitHub settings", () => {
  it("needs the four variables, and never uses the fake one in production", () => {
    for (const missing of Object.keys(ENV)) {
      configure({ ...ENV, [missing]: "" });
      expect(getGithubConfig(), missing).toBeNull();
    }
    configure({ ...ENV, GITHUB_FAKE_URL: "http://localhost:9" });
    expect(getGithubConfig()?.apiBase).toBe("http://localhost:9/api");
    vi.stubEnv("NODE_ENV", "production");
    expect(getGithubConfig()?.apiBase).toBe("https://api.github.com");
  });

  it("identifies the server with the app, else a token, else nothing", () => {
    configure();
    expect(githubReadAuthorization()).toBe(`Basic ${Buffer.from("id:secret").toString("base64")}`);
    configure({ GITHUB_TOKEN: "ghp" });
    expect(githubReadAuthorization()).toBe("Bearer ghp");
    configure({});
    expect(githubReadAuthorization()).toBeUndefined();
  });

  it("asks for no scope, with PKCE", () => {
    configure();
    const url = new URL(createGithubClient(getGithubConfig()!).authorizeUrl("st", "ch"));
    expect(url.origin + url.pathname).toBe("https://github.com/login/oauth/authorize");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client_id: "id",
      redirect_uri: ENV.OAUTH_GITHUB_CALLBACK_URL,
      response_type: "code",
      state: "st",
      code_challenge: "ch",
      code_challenge_method: "S256",
      prompt: "select_account",
    });
  });
});

it("reads the number of commits from the last page", () => {
  const link = (rel: string) => `<https://api.github.com/x?per_page=1&page=12>; rel="${rel}"`;
  expect(lastPage(`${link("next")}, ${link("last")}`)).toBe(12);
  expect(lastPage(link("next"))).toBeNull();
  expect(lastPage(null)).toBeNull();
});

describe("state of the connection", () => {
  const state = { userId: "u-1", codeVerifier: "v", returnTo: "/projects/p-1" };

  it("comes back as it left, for ten minutes, and cannot be altered", () => {
    const value = createGithubLinkState(state);
    expect(readGithubLinkState(value)).toMatchObject(state);
    const [encoded, signature] = value.split(".");
    const other = Buffer.from(JSON.stringify({ ...state, userId: "u-2", exp: 9e15 })).toString(
      "base64url",
    );
    for (const bad of [undefined, "", encoded!, `${other}.${signature}`, `${value}.x`, `${encoded}.`]) {
      expect(readGithubLinkState(bad)).toBeNull();
    }
    vi.useFakeTimers({ now: Date.now() + 11 * 60 * 1000 });
    expect(readGithubLinkState(value)).toBeNull();
  });

  it("is not interchangeable with the Google sign-in", () => {
    expect(readGithubLinkState(createOAuthState("v", { browserNonce: "n" }))).toBeNull();
    expect(parseOAuthState(createGithubLinkState(state))).toBeNull();
  });

  it("only returns to a page of the site", () => {
    const back = (value: unknown) => safeReturnTo(value, "https://web.test");
    expect(back("/en/projects/p-1?x=1#y")).toBe("/en/projects/p-1?x=1");
    for (const bad of [
      "//evil.test",
      "/\\evil.test",
      "https://evil.test",
      "javascript:alert(1)",
      "profile",
      "/\t/evil.test",
      ["/a"],
      undefined,
      `/${"a".repeat(300)}`,
    ]) {
      expect(back(bad), String(bad)).toBe("/profile");
    }
  });
});

describe("nextProof", () => {
  const start = new Date("2026-12-01T00:00:00Z");
  const now = new Date("2026-12-08T00:00:00Z");
  const later = new Date("2026-12-09T00:00:00Z");
  const badge = {
    kind: "contributor" as const,
    commitCount: 3,
    verifiedAt: start,
    failures: 0,
    failureReason: null,
    checkedAt: start,
  };

  it("keeps the date of a badge, and restarts it when the badge changes", () => {
    const more = nextProof(badge, { kind: "contributor", commitCount: 9 }, now);
    expect(more).toMatchObject({ commitCount: 9, verifiedAt: start, failures: 0 });
    const owner = nextProof(badge, { kind: "owner", commitCount: null }, now);
    expect(owner).toMatchObject({ kind: "owner", commitCount: null, verifiedAt: now });
  });

  it("removes a badge at the second failure in a row, a day after the first", () => {
    const lost = { kind: null, reason: "no_commits" as const };
    const first = nextProof(badge, lost, now);
    expect(first).toMatchObject({ kind: "contributor", commitCount: 3, failures: 1 });
    // Sooner, it changes nothing: the day still counts from the first one.
    expect(nextProof(first, lost, new Date(later.getTime() - 1))).toEqual(first);
    expect(nextProof(first, lost, later)).toMatchObject({ kind: null, commitCount: null });
    const back = nextProof(first, { kind: "contributor", commitCount: 3 }, now);
    expect(back).toMatchObject({ failures: 0, failureReason: null, verifiedAt: start });
    expect(nextProof(null, lost, now)).toMatchObject({ kind: null, failureReason: "no_commits" });
  });
});
