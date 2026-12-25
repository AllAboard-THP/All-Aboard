/** GitHub in memory, for the verified repositories. Answers like the real API, checked on 2026-12-25. */
import { createHash } from "node:crypto";
import type { GithubFetch } from "../lib/github-readme.js";

export type FakeRepo = {
  id: number;
  fullName: string;
  ownerId: number;
  forkOf?: string;
  language?: string | null;
  license?: string | null;
  pushedAt?: string;
  archived?: boolean;
  /** Commits per GitHub user name. */
  commits?: Record<string, number>;
  empty?: boolean;
};

const CLIENT = "client-id";
const SECRET = "client-secret";

export function createFakeGithub() {
  const accounts = new Map<number, string>();
  /** By lower-case `owner/repo`: old names can lead to a renamed repository. */
  const repos = new Map<string, FakeRepo>();
  const codes = new Map<string, { accountId: number; challenge: string }>();
  const tokens = new Map<string, number>();
  const requests: string[] = [];
  let down: number | null = null;
  let next = 0;

  const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
    new Response(status === 204 ? null : JSON.stringify(body), { status, headers });
  const basic = `Basic ${Buffer.from(`${CLIENT}:${SECRET}`).toString("base64")}`;

  const fetch: GithubFetch = async (url, init) => {
    const { pathname, searchParams, host } = new URL(url);
    const method = init.method ?? "GET";
    const authorization = new Headers(init.headers).get("authorization");
    requests.push(`${method} ${pathname}`);

    if (host === "github.com" && pathname === "/login/oauth/access_token") {
      const body = JSON.parse(String(init.body)) as Record<string, string>;
      const code = codes.get(body.code!);
      codes.delete(body.code!);
      const challenge = createHash("sha256").update(body.code_verifier!).digest("base64url");
      if (body.client_secret !== SECRET || code?.challenge !== challenge) {
        return json({ error: "bad_verification_code" });
      }
      const token = `gho_secret_${(next += 1)}`;
      tokens.set(token, code.accountId);
      return json({ access_token: token, scope: "", token_type: "bearer" });
    }
    if (down) return down === 403 ? json({}, 403, { "x-ratelimit-remaining": "0" }) : json({}, down);
    if (pathname === "/user") {
      const id = tokens.get(authorization?.replace("Bearer ", "") ?? "");
      return id ? json({ id, login: accounts.get(id), type: "User" }) : json({}, 401);
    }
    if (authorization !== basic) return json({ message: "Bad credentials" }, 401);
    if (method === "DELETE" && pathname === `/applications/${CLIENT}/grant`) {
      tokens.delete((JSON.parse(String(init.body)) as { access_token: string }).access_token);
      return json(null, 204);
    }
    const user = /^\/user\/(\d+)$/.exec(pathname);
    if (user) {
      const login = accounts.get(Number(user[1]));
      return login ? json({ id: Number(user[1]), login }) : json({}, 404);
    }
    const match = /^\/repos\/([^/]+\/[^/]+)(\/commits)?$/.exec(pathname);
    const repo = match ? repos.get(match[1]!.toLowerCase()) : undefined;
    if (!repo) return json({ message: "Not Found" }, 404);
    if (!match![2]) {
      return json({
        id: repo.id,
        full_name: repo.fullName,
        owner: { id: repo.ownerId },
        fork: Boolean(repo.forkOf),
        ...(repo.forkOf ? { parent: { full_name: repo.forkOf } } : {}),
        language: repo.language ?? null,
        license: repo.license ? { spdx_id: repo.license } : null,
        pushed_at: repo.pushedAt ?? "2026-12-20T10:00:00Z",
        archived: repo.archived ?? false,
        stargazers_count: 4381,
      });
    }
    if (repo.empty) return json({ message: "Git Repository is empty." }, 409);
    const count = repo.commits?.[searchParams.get("author") ?? ""] ?? 0;
    const page = (n: number, rel: string) =>
      `<https://api.github.com/repositories/${repo.id}/commits?author=x&per_page=1&page=${n}>; rel="${rel}"`;
    return json(
      count > 0 ? [{ sha: "abc" }] : [],
      200,
      count > 1 ? { link: `${page(2, "next")}, ${page(count, "last")}` } : {},
    );
  };

  return {
    fetch,
    requests,
    accounts,
    tokens,
    env: { GITHUB_CLIENT_ID: CLIENT, GITHUB_CLIENT_SECRET: SECRET },
    addRepo(repo: FakeRepo, ...oldNames: string[]) {
      for (const name of [repo.fullName, ...oldNames]) repos.set(name.toLowerCase(), repo);
      return repo;
    },
    removeRepo: (fullName: string) => repos.delete(fullName.toLowerCase()),
    /** The person accepts on GitHub: the code of the redirect. */
    accept(authorizeUrl: string, accountId: number) {
      const code = `code-${(next += 1)}`;
      codes.set(code, {
        accountId,
        challenge: new URL(authorizeUrl).searchParams.get("code_challenge") ?? "",
      });
      return code;
    },
    /** `403`: rate limit. `null`: back to normal. */
    setDown(status: number | null) {
      down = status;
    },
  };
}
