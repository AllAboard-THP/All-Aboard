/** "Post again" (missions.md, slice 11) when the session is over: the copy survives the sign-in. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import NewMissionPage from "@/app/[locale]/(app)/missions/new/page";
import { sanitizeReturnTo } from "@/lib/sanitize-return-to";

const token = vi.fn<() => string | undefined>();
const fetchMock = vi.fn();

/** Like the real one: nothing runs after a redirect. */
vi.mock("@/i18n/navigation", () => ({
  redirect: ({ href }: { href: string }) => {
    throw new Error(`to ${href}`);
  },
}));
vi.mock("@/components/features/mission-form-page", () => ({ MissionFormPage: () => null }));
vi.mock("next-intl/server", () => ({ getLocale: async () => "fr" }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => (token() ? { value: token() } : undefined) }),
}));

beforeEach(() => {
  token.mockReset();
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

/** Where the page sends the visitor, then where the sign-in page sends them back. */
async function roundTrip(query: Record<string, string | string[]>) {
  const error = await NewMissionPage({ searchParams: Promise.resolve(query) }).then(
    () => new Error("no redirect"),
    (e: Error) => e,
  );
  const url = new URL(error.message.replace(/^to /, ""), "http://web.test");
  return [url.pathname, sanitizeReturnTo(url.searchParams.get("returnTo"))];
}

describe("new mission without a session", () => {
  it("comes back to the mission to copy", async () => {
    expect(await roundTrip({ from: "m1" })).toEqual(["/login", "/missions/new?from=m1"]);
  });

  it("does the same when the session has expired", async () => {
    token.mockReturnValue("old");
    fetchMock.mockImplementation(async () => Response.json({ error: "unauthorized" }, { status: 401 }));
    expect(await roundTrip({ from: "m1" })).toEqual(["/login", "/missions/new?from=m1"]);
  });

  it("keeps the id in one piece, whatever it holds", async () => {
    expect(await roundTrip({ from: "a&b=c#d" })).toEqual([
      "/login",
      "/missions/new?from=a%26b%3Dc%23d",
    ]);
  });

  it.each([[{}], [{ from: "" }], [{ from: ["m1", "m2"] }]])(
    "comes back to an empty form for %j",
    async (query) => {
      expect(await roundTrip(query as Record<string, string | string[]>)).toEqual([
        "/login",
        "/missions/new",
      ]);
    },
  );
});
