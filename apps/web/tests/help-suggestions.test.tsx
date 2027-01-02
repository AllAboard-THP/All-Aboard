import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { createTranslator } from "next-intl";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { HelpSuggestion, HelpSuggestionsResponse } from "@allaboard/types";

import { HelpSuggestionsList } from "@/components/features/help-suggestions-list";
import { HelpSuggestionsPanel } from "@/components/features/help-suggestions-panel";
import { HomeContent } from "@/components/features/home-content";
import { SkillTags } from "@/components/features/skill-tags";
import fr from "../messages/fr.json";
import { renderWithI18n } from "./i18n-test-utils";

vi.mock("@/i18n/navigation", () => ({
  Link: ({ children, href, ...props }: { children: React.ReactNode; href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));
vi.mock("next-intl/server", () => ({
  getTranslations: async (namespace: string) =>
    createTranslator({ locale: "fr", messages: fr as never, namespace: namespace as never }),
  getLocale: async () => "fr",
}));
vi.mock("@/components/features/feed-filters", () => ({ FeedFilters: () => null }));
vi.mock("@/components/features/feed-pagination", () => ({
  FeedPagination: ({ total }: { total: number }) => <p>{total} in all</p>,
}));
vi.mock("@/components/features/post-social-actions", () => ({ PostSocialActions: () => null }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const labels = {
  author: (name: string) => `Par ${name}`,
  formatDate: () => "hier",
  responsesCount: (count: number) => `${count} réponse`,
  likesCount: (count: number) => `${count}`,
  urgent: "Urgent",
  resolved: "Résolue",
  inDiscussion: "En discussion",
  unanswered: "Sans réponse",
  filterByTagAria: (tag: string) => tag,
  forProject: (title: string) => title,
};
const request = (id: string) => ({
  id,
  title: `Request ${id}`,
  authorId: "bob",
  authorDisplayName: "Bob",
  createdAt: "2026-12-30T10:00:00.000Z",
});
const suggestion = (id: string, ...topics: string[]): HelpSuggestion => ({ request: request(id), topics });
const answer = (items: HelpSuggestion[], topics = ["React", "Git"]): HelpSuggestionsResponse => ({
  items,
  topics,
  pagination: { page: 1, limit: 15, total: items.length },
});
const params = { state: "for_you" as const, page: 1, limit: 15 };
const list = async (suggestions: HelpSuggestionsResponse | null, signedIn = true) =>
  renderWithI18n(await HelpSuggestionsList({ suggestions, signedIn, params, labels }));

describe("the requests for a member", () => {
  it("says what they are based on, and why each one is there", async () => {
    await list(answer([suggestion("1", "React"), suggestion("2", "React", "Git")]));
    expect(screen.getByTestId("suggestions-basis").textContent).toMatch(/^D’après React, Git\./);
    expect(screen.getAllByTestId("post-card-note").map((note) => note.textContent)).toEqual([
      "Dans vos compétences : React",
      "Dans vos compétences : React, Git",
    ]);
    expect(screen.getByText("2 in all")).toBeTruthy();
  });

  it("explains an empty list: nothing known, nothing that matches, or signed out", async () => {
    await list(answer([], []));
    const hrefs = () => screen.getAllByRole("link").map((link) => link.getAttribute("href"));
    expect(screen.getByTestId("suggestions-unknown").textContent).toContain("Rien à déclarer ici.");
    expect(hrefs()).toEqual(["/missions", "/projects/new"]);
    cleanup();
    await list(answer([]));
    expect(screen.getByTestId("suggestions-basis")).toBeTruthy();
    expect(hrefs()).toEqual(["/feed?state=unanswered"]);
    cleanup();
    await list(null, false);
    expect(screen.getByTestId("suggestions-signed-out")).toBeTruthy();
    expect(hrefs()).toEqual(["/login?returnTo=%2Ffeed%3Fstate%3Dfor_you"]);
  });

  it("has a panel that leads to the whole list", async () => {
    renderWithI18n(await HelpSuggestionsPanel({ items: [suggestion("1", "React")], labels }));
    const panel = screen.getByTestId("feed-suggestions");
    expect(within(panel).getByRole("link", { name: "Tout voir" }).getAttribute("href")).toBe("/feed?state=for_you");
    expect(within(panel).getByTestId("post-card-note").textContent).toBe("Dans vos compétences : React");
  });
});

describe("beside the feed", () => {
  type Props = Parameters<typeof HomeContent>[0];
  /** The ids each panel gets: they are server components, read from the tree. */
  async function panels(props: Partial<Props>) {
    const tree = await HomeContent({
      feed: { items: [], pagination: { page: 1, limit: 15, total: 0 } },
      feedError: null,
      subjects: [],
      params: { page: 1, limit: 15 },
      signedIn: true,
      ...props,
    });
    const found: Record<string, string[]> = {};
    const walk = (node: unknown): void => {
      if (Array.isArray(node)) return node.forEach(walk);
      const element = node as { type?: { name?: string }; props?: { items?: never[]; children?: unknown } } | null;
      if (!element || typeof element !== "object" || !element.props) return;
      const name = typeof element.type === "function" ? (element.type as { name: string }).name : "";
      if (name === "HelpSuggestionsPanel") {
        found.suggestions = (element.props.items as unknown as HelpSuggestion[]).map((one) => one.request.id);
      }
      if (name === "UnansweredWidget") {
        found.unanswered = (element.props.items as unknown as { id: string }[]).map((one) => one.id);
      }
      walk(element.props.children);
    };
    walk(tree);
    return found;
  }

  it("shows three at most, and no request twice", async () => {
    const items = ["1", "2", "3", "4", "5"].map((id) => suggestion(id, "React"));
    const feed = {
      items: [request("1")],
      pagination: { page: 1, limit: 15, total: 1 },
      widgets: { unanswered: [request("2"), request("9")] },
    };
    expect(await panels({ suggestions: answer(items), feed })).toEqual({
      suggestions: ["2", "3", "4"],
      unanswered: ["9"],
    });
    // Nothing known, or an older API: the feed as it was.
    expect(await panels({ suggestions: answer([], []), feed })).toEqual({ unanswered: ["2", "9"] });
    expect(await panels({ suggestions: null, feed })).toEqual({ unanswered: ["2", "9"] });
  });
});

describe("skills of the catalogue in the request form", () => {
  function Form({ start }: { start: string[] }) {
    const [tags, setTags] = useState(start);
    return (
      <>
        <SkillTags tags={tags} onChange={setTags} />
        <output>{tags.join(",")}</output>
      </>
    );
  }
  const show = (start: string[], response = Response.json({
    items: [
      { id: "1", slug: "react", label: "React" },
      { id: "2", slug: "ruby-on-rails", label: "Ruby on Rails" },
    ],
  })) => {
    vi.stubGlobal("fetch", vi.fn(async () => response));
    renderWithI18n(
      <QueryClientProvider client={new QueryClient()}>
        <Form start={start} />
      </QueryClientProvider>,
    );
  };

  it("adds and removes a tag, and knows the ones already typed", async () => {
    show(["hooks", "Ruby on Rails"]);
    const button = (name: string) => screen.findByRole("button", { name });
    expect((await button("Ruby on Rails")).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(await button("React"));
    expect(screen.getByRole("status").textContent).toBe("hooks,Ruby on Rails,react");
    fireEvent.click(await button("Ruby on Rails"));
    expect(screen.getByRole("status").textContent).toBe("hooks,react");
    expect((await button("React")).getAttribute("aria-pressed")).toBe("true");
  });

  it("stays out of the way without a catalogue", async () => {
    show(["hooks"], new Response(null, { status: 503 }));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(screen.queryByTestId("skill-tags")).toBeNull();
    expect(screen.getByRole("status").textContent).toBe("hooks");
  });
});
