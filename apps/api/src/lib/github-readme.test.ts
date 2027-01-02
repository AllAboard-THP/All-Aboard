import { describe, expect, it } from "vitest";
import {
  absolutizeReadmeLinks,
  fetchGithubReadme,
  parseGithubRepoUrl,
  readmeBases,
  type GithubFetch,
} from "./github-readme";

const bases = readmeBases(
  "https://github.com/acme/bike-map/blob/main/docs/README.md",
  "https://raw.githubusercontent.com/acme/bike-map/main/docs/README.md",
  "docs/README.md",
);

describe("parseGithubRepoUrl", () => {
  it("reads owner and repository, with or without .git or a trailing slash", () => {
    expect(parseGithubRepoUrl("https://github.com/acme/bike-map")).toEqual({
      owner: "acme",
      repo: "bike-map",
    });
    expect(parseGithubRepoUrl("https://github.com/acme/bike-map.git")).toEqual({
      owner: "acme",
      repo: "bike-map",
    });
    expect(parseGithubRepoUrl("https://github.com/acme/bike-map/")?.repo).toBe("bike-map");
  });

  it("refuses other hosts and deeper paths", () => {
    expect(parseGithubRepoUrl("https://gitlab.com/acme/bike-map")).toBeNull();
    expect(parseGithubRepoUrl("https://github.com/acme/bike-map/tree/main")).toBeNull();
    expect(parseGithubRepoUrl("http://github.com/acme/bike-map")).toBeNull();
  });
});

describe("absolutizeReadmeLinks", () => {
  it("points relative links to github.com and relative images to raw files", () => {
    const out = absolutizeReadmeLinks(
      [
        "See [the guide](guide.md#setup) and [the license](/LICENSE).",
        "![Screenshot](./img/screen.png) ![Logo](/assets/logo.svg)",
        "[![Build](badge.svg)](https://ci.example.com/acme)",
      ].join("\n"),
      bases,
    );
    expect(out).toContain(
      "[the guide](https://github.com/acme/bike-map/blob/main/docs/guide.md#setup)",
    );
    expect(out).toContain("[the license](https://github.com/acme/bike-map/blob/main/LICENSE)");
    expect(out).toContain(
      "![Screenshot](https://raw.githubusercontent.com/acme/bike-map/main/docs/img/screen.png)",
    );
    expect(out).toContain(
      "![Logo](https://raw.githubusercontent.com/acme/bike-map/main/assets/logo.svg)",
    );
    expect(out).toContain(
      "[![Build](https://raw.githubusercontent.com/acme/bike-map/main/docs/badge.svg)](https://ci.example.com/acme)",
    );
  });

  it("keeps absolute URLs, anchors, mail links and fenced code", () => {
    const source = [
      "[Site](https://bike.example.com) [Top](#top) [Mail](mailto:a@b.c)",
      "```md",
      "[not a link](relative.md)",
      "```",
      "[ref]: ../CONTRIBUTING.md",
    ].join("\n");
    const out = absolutizeReadmeLinks(source, bases);
    expect(out).toContain("[Site](https://bike.example.com) [Top](#top) [Mail](mailto:a@b.c)");
    expect(out).toContain("[not a link](relative.md)");
    expect(out).toContain("[ref]: https://github.com/acme/bike-map/blob/main/CONTRIBUTING.md");
  });
});

describe("fetchGithubReadme", () => {
  function fakeFetch(status: number, body?: unknown, headers: Record<string, string> = {}) {
    const calls: { url: string; init: RequestInit }[] = [];
    const fetch: GithubFetch = async (url, init) => {
      calls.push({ url, init });
      return new Response(body === undefined ? null : JSON.stringify(body), {
        status,
        headers,
      });
    };
    return { fetch, calls };
  }

  it("decodes the README and sends the token when there is one", async () => {
    const { fetch, calls } = fakeFetch(200, {
      content: Buffer.from("# Bike map\r\n\r\n![shot](shot.png)").toString("base64"),
      encoding: "base64",
      path: "README.md",
      html_url: "https://github.com/acme/bike-map/blob/main/README.md",
      download_url: "https://raw.githubusercontent.com/acme/bike-map/main/README.md",
    });
    const result = await fetchGithubReadme({ owner: "acme", repo: "bike-map" }, {
      fetch,
      authorization: "Bearer ghp_test",
    });
    expect(calls[0]?.url).toBe("https://api.github.com/repos/acme/bike-map/readme");
    expect((calls[0]?.init.headers as Record<string, string>).authorization).toBe(
      "Bearer ghp_test",
    );
    expect(result).toEqual({
      ok: true,
      readme: {
        markdown:
          "# Bike map\n\n![shot](https://raw.githubusercontent.com/acme/bike-map/main/shot.png)",
        path: "README.md",
        htmlUrl: "https://github.com/acme/bike-map/blob/main/README.md",
      },
    });
  });

  it("maps GitHub failures", async () => {
    const ref = { owner: "acme", repo: "bike-map" };
    expect(await fetchGithubReadme(ref, { fetch: fakeFetch(404).fetch })).toEqual({
      ok: false,
      error: "readme_not_found",
    });
    expect(
      await fetchGithubReadme(ref, {
        fetch: fakeFetch(403, {}, { "x-ratelimit-remaining": "0" }).fetch,
      }),
    ).toEqual({ ok: false, error: "github_rate_limited" });
    expect(await fetchGithubReadme(ref, { fetch: fakeFetch(500).fetch })).toEqual({
      ok: false,
      error: "github_unavailable",
    });
    const throwing: GithubFetch = async () => {
      throw new Error("network down");
    };
    expect(await fetchGithubReadme(ref, { fetch: throwing })).toEqual({
      ok: false,
      error: "github_unavailable",
    });
  });
});
