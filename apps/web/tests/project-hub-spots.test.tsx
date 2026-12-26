import type { Project, ProjectOpenSpot } from "@allaboard/types";
import { cleanup, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ProjectHubCard } from "@/components/features/project-hub-card";
import { ProjectsHubContent } from "@/components/features/projects-hub-content";
import type { ProjectsPageParams } from "@/lib/projects-search-params";
import { renderWithI18n } from "./i18n-test-utils";

vi.mock("@/i18n/navigation", () => ({
  Link: ({ children, ...props }: React.ComponentProps<"a">) => <a {...props}>{children}</a>,
}));
vi.mock("next-intl/server", async () => {
  const { createTranslator } = await import("next-intl");
  const messages = (await import("../messages/en.json")).default;
  return {
    getTranslations: async (namespace: string) =>
      createTranslator({ locale: "en", messages, namespace: namespace as "projects.hub" }),
  };
});

afterEach(cleanup);

const skill = (slug: string) => ({ id: `id-${slug}`, slug, label: slug.toUpperCase(), active: true });
const spot = (title: string, ...skills: string[]): ProjectOpenSpot => ({
  id: title,
  title,
  skills: skills.map(skill),
});
const project = (more: Partial<Project> = {}): Project => ({
  id: "p-1",
  title: "Bike map",
  summary: "A map of bike lanes.",
  skills: [],
  owner: { id: "u-1", displayName: "Alice M." },
  contributors: [],
  newContributors: [],
  voteCount: 0,
  skillVouches: [],
  lookingForHelp: false,
  openSpots: [],
  createdAt: "2026-12-26T10:00:00.000Z",
  updatedAt: "2026-12-26T10:00:00.000Z",
  ...more,
});

async function hub(params: Partial<ProjectsPageParams>, items: Project[] = []) {
  return ProjectsHubContent({
    items,
    hasMore: false,
    error: null,
    params: { sort: "recent", page: 1, ...params },
    skills: [skill("css"), skill("sql")],
  });
}

/** The props the hub gives to its cards. */
function cardProps(node: unknown): React.ComponentProps<typeof ProjectHubCard>[] {
  if (Array.isArray(node)) return node.flatMap(cardProps);
  if (!node || typeof node !== "object" || !("props" in node)) return [];
  const element = node as React.ReactElement<{ children?: unknown }>;
  return element.type === ProjectHubCard ?
      [element.props as unknown as React.ComponentProps<typeof ProjectHubCard>]
    : cardProps(element.props.children);
}

describe("open spots in the projects hub", () => {
  it("shows the state on the card, and names the spots only when asked", async () => {
    const one = project({ openSpots: [spot("Design")], lookingForHelp: true, voteCount: 2 });
    renderWithI18n(await ProjectHubCard({ project: one }), { locale: "en" });
    expect(screen.getByTestId("project-spots-state").textContent).toBe("1 open spot");
    expect(screen.getByTestId("project-looking-for-help")).toBeTruthy();
    expect(screen.queryByTestId("project-hub-spots")).toBeNull();
    cleanup();

    const two = [spot("Design"), spot("Tests")];
    renderWithI18n(await ProjectHubCard({ project: project({ openSpots: two }), spots: two }), {
      locale: "en",
    });
    expect(screen.getByTestId("project-spots-state").textContent).toBe("2 open spots");
    expect(screen.getByTestId("project-hub-spots").textContent).toBe("Open spots: “Design”, “Tests”");
    cleanup();

    renderWithI18n(await ProjectHubCard({ project: project() }), { locale: "en" });
    expect(screen.queryByTestId("project-spots-state")).toBeNull();
  });

  it("names the spots that match the filter", async () => {
    const items = [project({ openSpots: [spot("Design", "css"), spot("Data", "sql"), spot("Words")] })];
    const named = async (params: Partial<ProjectsPageParams>) =>
      cardProps(await hub(params, items)).map((card) => card.spots!.map((one) => one.title));
    expect(await named({})).toEqual([[]]);
    expect(await named({ skill: "css" })).toEqual([[]]);
    expect(await named({ spots: true })).toEqual([["Design", "Data", "Words"]]);
    expect(await named({ spots: true, skill: "css" })).toEqual([["Design"]]);
  });

  it("turns the filter on and off, and keeps the others", async () => {
    const link = () => screen.getByTestId("projects-spots-filter");
    renderWithI18n(await hub({ skill: "css", help: true, page: 3 }), { locale: "en" });
    expect(link().getAttribute("href")).toBe("/projects?skill=css&help=1&spots=1");
    expect(link().getAttribute("aria-current")).toBeNull();
    cleanup();
    renderWithI18n(await hub({ skill: "css", spots: true }), { locale: "en" });
    expect(link().getAttribute("href")).toBe("/projects?skill=css");
    expect(link().getAttribute("aria-current")).toBe("true");
  });

  it("says what was not found", async () => {
    const empty = async (params: Partial<ProjectsPageParams>) => {
      renderWithI18n(await hub(params), { locale: "en" });
      const { textContent } = screen.getByTestId("projects-empty");
      cleanup();
      return textContent;
    };
    expect(await empty({ spots: true })).toContain("No project has an open spot right now");
    expect(await empty({ spots: true, help: true })).toContain("Open a spot from its “Team” page.");
    expect(await empty({ spots: true, skill: "css" })).toContain("No open spot for CSS right now");
    expect(await empty({ help: true })).toContain("No project is looking for help right now");
    expect(await empty({ skill: "css" })).toContain("No CSS project yet");
  });
});
