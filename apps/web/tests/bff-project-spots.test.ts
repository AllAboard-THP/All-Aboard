import { existsSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import * as client from "@/lib/project-client";

vi.mock("next/cache", () => ({ revalidateTag: vi.fn() }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => ({ value: "jwt" }) }),
}));

type Handler = (request: Request, context: unknown) => Promise<Response>;

/** File of the route that answers a path of the site, with the ids of the path. */
function routeOf(path: string) {
  const names = ["id", "spotId"];
  const params: Record<string, string> = {};
  let last = "";
  const segments = path.split("/").slice(1).map((segment) => {
    const id = /^x-/.test(segment);
    const name =
      !id ? ""
      : last === "contributors" ? "userId"
      : last === "applications" ? "applicationId"
      : last === "updates" ? "updateId"
      : names[Object.keys(params).length]!;
    last = segment;
    if (!id) return segment;
    params[name] = segment;
    return `[${name}]`;
  });
  return { file: join("app", ...segments, "route.ts"), params };
}

const calls: [string, () => Promise<unknown>, string][] = [
  ["PATCH", () => client.confirmContributor("x-1", "x-2"), "/projects/x-1/contributors/x-2"],
  [
    "POST",
    () => client.createProjectSpot("x-1", { title: "Design", description: "Draw it." }),
    "/projects/x-1/spots",
  ],
  [
    "PATCH",
    () => client.updateProjectSpot("x-1", "x-2", { status: "closed" }),
    "/projects/x-1/spots/x-2",
  ],
  [
    "PUT",
    () => client.applyToProjectSpot("x-1", "x-2", "Hello there"),
    "/projects/x-1/spots/x-2/application",
  ],
  [
    "DELETE",
    () => client.withdrawProjectApplication("x-1", "x-2"),
    "/projects/x-1/spots/x-2/application",
  ],
  [
    "PATCH",
    () => client.answerProjectApplication("x-1", "x-3", "accepted"),
    "/projects/x-1/applications/x-3",
  ],
  ["POST", () => client.markProjectAnswersSeen(), "/me/project-applications/seen"],
  ["POST", () => client.postProjectUpdate("x-1", "Version 2."), "/projects/x-1/updates"],
  ["PATCH", () => client.editProjectUpdate("x-1", "x-4", "V2."), "/projects/x-1/updates/x-4"],
  [
    "POST",
    () => client.suggestProject({ text: "A map of bike lanes.", locale: "en" }),
    "/projects/suggestions",
  ],
  ["DELETE", () => client.deleteProjectUpdate("x-1", "x-4"), "/projects/x-1/updates/x-4"],
];

/** From the browser call to the API, through the route of the site. */
describe("open spots, updates and suggestions, from the browser to the API", () => {
  const upstream = vi.fn();
  beforeEach(() => {
    vi.stubEnv("API_URL", "http://api.test:4000");
    upstream.mockReset().mockImplementation(async () => Response.json({ items: [] }));
    vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
      if (url.startsWith("http://api.test")) return upstream(url, init);
      const { file, params } = routeOf(url);
      expect(existsSync(file), file).toBe(true);
      const route = (await import(/* @vite-ignore */ join(process.cwd(), file))) as Record<string, Handler>;
      const handler = route[init.method ?? "GET"];
      expect(handler, `${init.method} ${file}`).toBeTypeOf("function");
      // Node's Request refuses the AbortSignal of jsdom.
      return handler!(new Request(`http://web.test${url}`, { ...init, signal: undefined }), {
        params: Promise.resolve(params),
      });
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it.each(calls)("%s", async (method, send, path) => {
    await send();
    const [url, init] = upstream.mock.calls[0]!;
    expect([init.method, url]).toEqual([method, `http://api.test:4000${path}`]);
    expect(init.headers).toMatchObject({ authorization: "Bearer jwt" });
  });
});
