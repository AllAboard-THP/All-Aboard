/**
 * GitHub client of the verified repositories (Docs/product/projects.md, slice
 * 14). The member's token is used twice, to read their account and to delete
 * the authorisation: everything else reads public data with the OAuth app.
 */
import type { GithubFetch, GithubRepoRef } from "./github-readme.js";

export type GithubConfig = {
  clientId: string;
  clientSecret: string;
  callbackUrl: string;
  webAppUrl: string;
  /** `https://github.com`, or a fake one outside production. */
  webBase: string;
  apiBase: string;
};

function env(name: string): string | undefined {
  return process.env[name]?.trim() || undefined;
}

/** Null when the OAuth app is not set: the whole feature is hidden. */
export function getGithubConfig(): GithubConfig | null {
  const clientId = env("GITHUB_CLIENT_ID");
  const clientSecret = env("GITHUB_CLIENT_SECRET");
  const callbackUrl = env("OAUTH_GITHUB_CALLBACK_URL");
  const webAppUrl = env("WEB_APP_URL");
  if (!clientId || !clientSecret || !callbackUrl || !webAppUrl) return null;
  const fake = process.env.NODE_ENV === "production" ? undefined : env("GITHUB_FAKE_URL");
  return {
    clientId,
    clientSecret,
    callbackUrl,
    webAppUrl,
    webBase: fake ?? "https://github.com",
    apiBase: fake ? `${fake}/api` : "https://api.github.com",
  };
}

function basicAuth(config: GithubConfig): string {
  return `Basic ${Buffer.from(`${config.clientId}:${config.clientSecret}`).toString("base64")}`;
}

/**
 * Identifies the server to the public API: 5,000 requests per hour with the
 * OAuth app or a token, 60 without.
 */
export function githubReadAuthorization(): string | undefined {
  const config = getGithubConfig();
  if (config) return basicAuth(config);
  const token = env("GITHUB_TOKEN");
  return token ? `Bearer ${token}` : undefined;
}

export type GithubRepository = {
  id: number;
  fullName: string;
  ownerId: number;
  /** Null when it is not a fork. */
  forkOf: string | null;
  language: string | null;
  license: string | null;
  pushedAt: Date | null;
  archived: boolean;
};

/** `gone` is an answer; `unavailable` and `rate_limited` say nothing about the thing asked. */
export type GithubAnswer<T> =
  | { status: "ok"; value: T }
  | { status: "gone" | "unavailable" | "rate_limited" };

export type GithubClient = {
  authorizeUrl(state: string, codeChallenge: string): string;
  /** The member's token, or null when GitHub refuses the code. */
  exchangeCode(code: string, codeVerifier: string): Promise<string | null>;
  readAccount(token: string): Promise<{ id: number; login: string } | null>;
  /** All-Aboard keeps no access. False when GitHub did not confirm. */
  deleteAuthorization(token: string): Promise<boolean>;
  readRepository(ref: GithubRepoRef): Promise<GithubAnswer<GithubRepository>>;
  /** The user name of an account today: names change, ids do not. */
  readLogin(githubId: number): Promise<GithubAnswer<string>>;
  /** Commits of the default branch that GitHub attributes to this account. */
  countCommits(fullName: string, login: string): Promise<GithubAnswer<number>>;
};

const TIMEOUT_MS = 10_000;
const FULL_NAME_RE = /^[A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100}$/;

function record(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
}

function text(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function toRepository(body: unknown): GithubRepository | null {
  const repo = record(body);
  const ownerId = record(repo.owner).id;
  const fullName = text(repo.full_name);
  if (typeof repo.id !== "number" || typeof ownerId !== "number") return null;
  if (!fullName || !FULL_NAME_RE.test(fullName)) return null;
  const spdx = text(record(repo.license).spdx_id);
  const pushedAt = text(repo.pushed_at);
  return {
    id: repo.id,
    fullName,
    ownerId,
    forkOf: repo.fork === true ? (text(record(repo.parent).full_name) ?? "") : null,
    language: text(repo.language),
    // GitHub found a licence file but does not recognise it.
    license: spdx === "NOASSERTION" ? null : spdx,
    pushedAt: pushedAt && !Number.isNaN(Date.parse(pushedAt)) ? new Date(pushedAt) : null,
    archived: repo.archived === true,
  };
}

/** `<…&page=12>; rel="last"`: with one commit per page, the number of commits. */
export function lastPage(link: string | null): number | null {
  const url = link?.match(/<([^>]+)>;\s*rel="last"/)?.[1];
  const page = url ? Number(new URL(url).searchParams.get("page")) : NaN;
  return Number.isInteger(page) && page > 0 ? page : null;
}

export function createGithubClient(
  config: GithubConfig,
  doFetch: GithubFetch = (url, init) => fetch(url, init),
): GithubClient {
  const headers = {
    accept: "application/vnd.github+json",
    "x-github-api-version": "2022-11-28",
    "user-agent": "All-Aboard",
  };

  async function send(url: string, init: RequestInit): Promise<Response | null> {
    try {
      return await doFetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch {
      return null;
    }
  }

  async function read<T>(
    path: string,
    parse: (res: Response) => Promise<T | null>,
  ): Promise<GithubAnswer<T>> {
    const res = await send(`${config.apiBase}${path}`, {
      headers: { ...headers, authorization: basicAuth(config) },
    });
    if (!res) return { status: "unavailable" };
    if (res.status === 404 || res.status === 451) return { status: "gone" };
    if (
      res.status === 429 ||
      (res.status === 403 &&
        (res.headers.get("x-ratelimit-remaining") === "0" || res.headers.has("retry-after")))
    ) {
      return { status: "rate_limited" };
    }
    const value = await parse(res).catch(() => null);
    return value === null ? { status: "unavailable" } : { status: "ok", value };
  }

  return {
    authorizeUrl(state, codeChallenge) {
      // No scope: read-only access to what is already public.
      const params = new URLSearchParams({
        client_id: config.clientId,
        redirect_uri: config.callbackUrl,
        response_type: "code",
        state,
        code_challenge: codeChallenge,
        code_challenge_method: "S256",
        prompt: "select_account",
      });
      return `${config.webBase}/login/oauth/authorize?${params.toString()}`;
    },

    async exchangeCode(code, codeVerifier) {
      const res = await send(`${config.webBase}/login/oauth/access_token`, {
        method: "POST",
        headers: { accept: "application/json", "content-type": "application/json" },
        body: JSON.stringify({
          client_id: config.clientId,
          client_secret: config.clientSecret,
          code,
          code_verifier: codeVerifier,
          redirect_uri: config.callbackUrl,
        }),
      });
      if (!res?.ok) return null;
      // A refused code is a 200 with an `error` field.
      return text(record(await res.json().catch(() => null)).access_token);
    },

    async readAccount(token) {
      const res = await send(`${config.apiBase}/user`, {
        headers: { ...headers, authorization: `Bearer ${token}` },
      });
      if (!res?.ok) return null;
      const body = record(await res.json().catch(() => null));
      const login = text(body.login);
      return typeof body.id === "number" && login ? { id: body.id, login } : null;
    },

    async deleteAuthorization(token) {
      const res = await send(
        `${config.apiBase}/applications/${encodeURIComponent(config.clientId)}/grant`,
        {
          method: "DELETE",
          headers: {
            ...headers,
            authorization: basicAuth(config),
            "content-type": "application/json",
          },
          body: JSON.stringify({ access_token: token }),
        },
      );
      return res?.status === 204;
    },

    readRepository: (ref) =>
      read(
        // A renamed repository redirects to its id: `fetch` follows.
        `/repos/${encodeURIComponent(ref.owner)}/${encodeURIComponent(ref.repo)}`,
        async (res) => (res.ok ? toRepository(await res.json()) : null),
      ),

    readLogin: (githubId) =>
      read(`/user/${githubId}`, async (res) =>
        res.ok ? text(record(await res.json()).login) : null,
      ),

    countCommits: (fullName, login) =>
      read(
        `/repos/${fullName}/commits?author=${encodeURIComponent(login)}&per_page=1`,
        async (res) => {
          // An empty repository.
          if (res.status === 409) return 0;
          if (!res.ok) return null;
          const last = lastPage(res.headers.get("link"));
          if (last) return last;
          const body: unknown = await res.json();
          return Array.isArray(body) ? body.length : null;
        },
      ),
  };
}
