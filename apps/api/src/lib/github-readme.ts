/**
 * README import for projects (Docs/product/projects.md, slice 2): read a public
 * repository's README through the GitHub REST API and make its relative links
 * absolute, so the text still works once copied into All-Aboard.
 */

export type GithubRepoRef = { owner: string; repo: string };

export type GithubReadme = {
  markdown: string;
  /** Path of the README in the repository, for example `README.md`. */
  path: string;
  /** The README on github.com. */
  htmlUrl: string;
};

export type GithubReadmeResult =
  | { ok: true; readme: GithubReadme }
  | {
      ok: false;
      error: "readme_not_found" | "github_rate_limited" | "github_unavailable";
    };

export type GithubFetch = (url: string, init: RequestInit) => Promise<Response>;

const REPO_URL_RE =
  /^https:\/\/github\.com\/([A-Za-z0-9](?:[A-Za-z0-9-]{0,38}))\/([A-Za-z0-9._-]{1,100}?)(?:\.git)?\/?$/;

/** `https://github.com/<owner>/<repo>` (optional `.git` or `/`) → its parts. */
export function parseGithubRepoUrl(url: string): GithubRepoRef | null {
  const match = REPO_URL_RE.exec(url.trim());
  if (!match) return null;
  return { owner: match[1]!, repo: match[2]! };
}

const IMAGE_EXT_RE = /\.(?:png|jpe?g|gif|svg|webp|avif|bmp|ico)$/i;
/** Has a scheme (`https:`, `mailto:`…), is protocol-relative or an anchor. */
const NOT_RELATIVE_RE = /^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i;

type Bases = {
  /** Folder of the README on github.com: `https://github.com/o/r/blob/<ref>/docs/`. */
  linkDir: string;
  /** Repository root on github.com: `https://github.com/o/r/blob/<ref>/`. */
  linkRoot: string;
  /** Same folder on raw.githubusercontent.com, for images. */
  rawDir: string;
  rawRoot: string;
};

function resolveTarget(target: string, bases: Bases): string {
  if (!target || NOT_RELATIVE_RE.test(target)) return target;
  const pathPart = target.split(/[?#]/, 1)[0] ?? "";
  const image = IMAGE_EXT_RE.test(pathPart);
  if (target.startsWith("/")) {
    return new URL(target.slice(1), image ? bases.rawRoot : bases.linkRoot).toString();
  }
  return new URL(target, image ? bases.rawDir : bases.linkDir).toString();
}

/** `](target` of inline links and images. */
const INLINE_TARGET_RE = /(\]\(\s*<?)([^)\s>]+)/g;
/** `[label]: target` reference definitions. */
const REFERENCE_DEF_RE = /^(\s{0,3}\[[^\]]+\]:\s*<?)(\S+?)(?=>?(?:\s|$))/;
const FENCE_RE = /^\s{0,3}(```|~~~)/;

/**
 * Makes the relative targets of links, images and reference definitions
 * absolute. Images point to raw files, other links to github.com. Fenced code
 * blocks are left as they are.
 */
export function absolutizeReadmeLinks(markdown: string, bases: Bases): string {
  let fence: string | null = null;
  return markdown
    .split("\n")
    .map((line) => {
      const fenceMatch = FENCE_RE.exec(line);
      if (fenceMatch) {
        if (fence === null) fence = fenceMatch[1]!;
        else if (fence === fenceMatch[1]) fence = null;
        return line;
      }
      if (fence !== null) return line;
      return line
        .replace(INLINE_TARGET_RE, (_all, prefix: string, target: string) =>
          `${prefix}${resolveTarget(target, bases)}`,
        )
        .replace(REFERENCE_DEF_RE, (_all, prefix: string, target: string) =>
          `${prefix}${resolveTarget(target, bases)}`,
        );
    })
    .join("\n");
}

/** Bases from the README's `html_url`, `download_url` and `path`. */
export function readmeBases(htmlUrl: string, downloadUrl: string, path: string): Bases {
  const dir = (url: string) => url.slice(0, url.lastIndexOf("/") + 1);
  const root = (url: string) => url.slice(0, url.length - path.length);
  return {
    linkDir: dir(htmlUrl),
    linkRoot: root(htmlUrl),
    rawDir: dir(downloadUrl),
    rawRoot: root(downloadUrl),
  };
}

type ReadmeApiBody = {
  content?: string;
  encoding?: string;
  path?: string;
  html_url?: string;
  download_url?: string;
};

/** `GET /repos/{owner}/{repo}/readme`. Public repositories only. */
export async function fetchGithubReadme(
  ref: GithubRepoRef,
  options: { fetch?: GithubFetch; authorization?: string } = {},
): Promise<GithubReadmeResult> {
  const doFetch = options.fetch ?? ((url, init) => fetch(url, init));
  const url = `https://api.github.com/repos/${encodeURIComponent(ref.owner)}/${encodeURIComponent(ref.repo)}/readme`;
  let res: Response;
  try {
    res = await doFetch(url, {
      headers: {
        accept: "application/vnd.github+json",
        "x-github-api-version": "2022-11-28",
        "user-agent": "All-Aboard",
        ...(options.authorization ? { authorization: options.authorization } : {}),
      },
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    return { ok: false, error: "github_unavailable" };
  }

  if (res.status === 404) return { ok: false, error: "readme_not_found" };
  if (
    res.status === 429 ||
    (res.status === 403 && res.headers.get("x-ratelimit-remaining") === "0")
  ) {
    return { ok: false, error: "github_rate_limited" };
  }
  if (!res.ok) return { ok: false, error: "github_unavailable" };

  const body = (await res.json().catch(() => null)) as ReadmeApiBody | null;
  if (
    !body?.content ||
    body.encoding !== "base64" ||
    !body.path ||
    !body.html_url ||
    !body.download_url
  ) {
    return { ok: false, error: "github_unavailable" };
  }

  const raw = Buffer.from(body.content, "base64").toString("utf8").replace(/\r\n?/g, "\n");
  const markdown = absolutizeReadmeLinks(
    raw,
    readmeBases(body.html_url, body.download_url, body.path),
  );
  return { ok: true, readme: { markdown, path: body.path, htmlUrl: body.html_url } };
}
