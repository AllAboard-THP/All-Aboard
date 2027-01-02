import type { FeedProject, FeedResponse } from "@allaboard/types";
import { cleanup, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { metadata } from "@/app/[locale]/(app)/feed/page";
import { HomeContent } from "@/components/features/home-content";
import { parseFeedResponse } from "@/lib/api-server";
import { FEED_DEFAULT_LIMIT, type FeedPageParams } from "@/lib/feed-search-params";
import { renderWithI18n } from "./i18n-test-utils";

vi.mock("next/headers", () => ({ cookies: vi.fn() }));
vi.mock("@/i18n/navigation", () => ({
  Link: ({ children, ...props }: React.ComponentProps<"a">) => <a {...props}>{children}</a>,
}));
vi.mock("next-intl/server", async () => {
  const { createTranslator } = await import("next-intl");
  const messages = (await import("../messages/en.json")).default;
  return {
    getLocale: async () => "en",
    getTranslations: async (namespace: string) =>
      createTranslator({ locale: "en", messages, namespace: namespace as "feed" }),
  };
});
vi.mock("@/components/features/feed-pagination", () => ({
  FeedPagination: ({ counts }: { counts: string }) => <p data-testid="pagination">{counts}</p>,
}));
vi.mock("@/components/features/feed-filters", () => ({ FeedFilters: () => null }));
vi.mock("@/components/features/post-social-actions", () => ({ PostSocialActions: () => null }));
vi.mock("@/components/features/unanswered-widget", () => ({
  UnansweredWidget: ({ items }: { items: { title: string }[] }) => (
    <aside data-testid="unanswered">{items.map((item) => item.title).join()}</aside>
  ),
}));
// The page needs the server; only what it says to search engines is read here.
vi.mock("@/lib/api-server", async (original) => ({
  ...(await original<typeof import("@/lib/api-server")>()),
  fetchFeed: vi.fn(),
  fetchSubjects: vi.fn(),
}));

afterEach(cleanup);

const at = (hour: number) => `2026-12-26T${String(hour).padStart(2, "0")}:00:00.000Z`;
const request = (title: string, hour: number) => ({
  id: title,
  title,
  authorId: "bob",
  createdAt: at(hour),
});
const line = (
  title: string,
  hour: number,
  news: Partial<FeedProject["news"]> = {},
  project: Partial<FeedProject["project"]> = {},
): FeedProject => ({
  project: {
    id: title,
    title,
    skills: [],
    voteCount: 0,
    lookingForHelp: false,
    openSpots: [],
    ...project,
  },
  news: {
    kind: "created",
    text: "A map of bike lanes.",
    date: at(hour),
    person: { id: "u-1", displayName: "Alice M." },
    ...news,
  },
});
const spot = (title: string) => ({ id: title, title, skills: [] });

async function show(feed: Partial<FeedResponse>, params: Partial<FeedPageParams> = {}) {
  renderWithI18n(
    await HomeContent({
      feed: { items: [], ...feed },
      feedError: null,
      subjects: [],
      params: { page: 1, limit: FEED_DEFAULT_LIMIT, ...params },
    }),
    { locale: "en" },
  );
}

describe("projects in the feed", () => {
  it("puts requests and projects back in order", async () => {
    await show({
      items: [request("R 12", 12), request("R 9", 9)],
      projects: [line("P 11", 11), line("P 8", 8)],
    });
    const titles = within(screen.getByTestId("feed-ssr-list")).getAllByRole("heading");
    expect(titles.map((one) => one.textContent)).toEqual(["R 12", "P 11", "R 9", "P 8"]);
    expect(screen.getByRole("link", { name: "P 11" }).getAttribute("href")).toBe("/projects/P 11");
  });

  it("says what is new, by whom, and what the project needs", async () => {
    await show({
      projects: [
        line("Bike map", 12),
        line("Tram map", 11, { kind: "spot", text: "Design" }, { openSpots: [spot("Design")] }),
        line(
          "Bus map",
          10,
          { kind: "spot", text: "Tests" },
          { openSpots: [spot("Design"), spot("Tests")], voteCount: 3 },
        ),
      ],
    });
    const [created, one, two] = screen.getAllByTestId("feed-project");
    // Titles and texts are set with non-breaking spaces.
    const textOf = (element?: HTMLElement) => element!.textContent!.replace(/\s/g, " ");
    expect(textOf(created)).toContain("New project");
    expect(textOf(created)).toContain("A map of bike lanes.");
    expect(textOf(created)).toContain("By Alice M.");
    expect(textOf(one)).toContain("Open spot");
    expect(textOf(one)).toContain("“Design”");
    // The news says it already.
    expect(within(one!).queryByTestId("project-spots-state")).toBeNull();
    expect(within(two!).getByTestId("project-spots-state").textContent).toBe("2 open spots");
    cleanup();

    const news = { kind: "update" as const, text: "Version 2\nis online." };
    await show({ projects: [line("Bike map", 12, news, { openSpots: [spot("Design")] })] });
    const update = screen.getByTestId("feed-project");
    expect(textOf(update)).toContain("Update");
    expect(textOf(update)).toContain("Version 2 is online.");
    expect(within(update).getByTestId("project-spots-state").textContent).toBe("1 open spot");
  });

  it("keeps the unanswered requests that the first lines do not show", async () => {
    await show({
      items: [request("Seen", 12), request("Below", 7)],
      projects: [line("A", 11), line("B", 10), line("C", 9)],
      widgets: { unanswered: [request("Seen", 12), request("Below", 7)] },
    });
    expect(screen.getByTestId("unanswered").textContent).toBe("Below");
  });

  it("says what is missing, and counts what it lists", async () => {
    const empty = async (params: Partial<FeedPageParams>) => {
      await show({}, params);
      const { textContent } = screen.getByTestId("feed-empty");
      const href = screen.getByTestId("feed-empty").querySelector("a")!.getAttribute("href");
      cleanup();
      return [textContent, href];
    };
    expect(await empty({ type: "projects" })).toEqual([
      expect.stringContaining("No project yet"),
      "/projects/new",
    ]);
    expect(await empty({ type: "requests" })).toEqual([
      expect.stringContaining("No requests yet"),
      "/help/new",
    ]);
    expect((await empty({ q: "zzz" }))[0]).toContain("Nothing matches this search");

    const pagination = { page: 1, limit: 15, total: 40 };
    for (const [params, count] of [
      [{}, "all"],
      [{ type: "projects" }, "projects"],
      [{ type: "requests" }, "requests"],
      [{ subject: "rails" }, "requests"],
    ] as const) {
      await show({ items: [request("One", 9)], pagination }, params);
      expect(screen.getByTestId("pagination").textContent).toBe(count);
      cleanup();
    }
  });

  it("reads an older API, and leaves out news it does not know", () => {
    expect(parseFeedResponse({ items: [] })).toEqual({ items: [] });
    const known = line("Bike map", 12);
    const later = { ...line("Tram map", 11), news: { ...known.news, kind: "milestone" } };
    expect(parseFeedResponse({ items: [], projects: [known, later, null] }).projects).toEqual([
      known,
    ]);
  });

  it("stays out of search engines, and lets them reach the requests", () => {
    expect(metadata.robots).toEqual({ index: false, follow: true });
  });
});
