import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { FeedFilters } from "@/components/features/feed-filters";
import { renderWithI18n } from "./i18n-test-utils";

const push = vi.fn();

vi.mock("@/i18n/navigation", () => ({
  Link: ({ children, ...props }: React.ComponentProps<"a">) => <a {...props}>{children}</a>,
  useRouter: () => ({ push }),
}));

const subjects = [
  { id: "s1", slug: "react", name: "React" },
  { id: "s2", slug: "rails", name: "Rails" },
] as never[];

const types = () => screen.getByRole("navigation", { name: "Choisir ce que montre le feed" });
const states = () => screen.queryByRole("navigation", { name: "Filtrer les demandes par état" });

describe("FeedFilters", () => {
  afterEach(() => {
    cleanup();
    push.mockReset();
  });

  it("offers every subject behind one button", async () => {
    renderWithI18n(<FeedFilters subjects={subjects} params={{ page: 2, limit: 20 }} />);
    const button = screen.getByRole("button", { name: "Filtrer par matière : Toutes les matières" });
    expect(button.textContent).toBe("Matière");

    await userEvent.click(button);
    const items = screen.getAllByRole("menuitem");
    expect(items.map((item) => item.textContent)).toEqual(["Toutes les matières", "React", "Rails"]);
    expect(items[1]!.getAttribute("href")).toContain("subject=react");
    expect(items[1]!.getAttribute("href")).not.toContain("page=2");
  });

  it("shows the chosen subject and a way to clear the filters", () => {
    renderWithI18n(
      <FeedFilters subjects={subjects} params={{ page: 1, limit: 20, subject: "rails" }} />,
    );
    expect(screen.getByRole("button", { name: "Filtrer par matière : Rails" }).textContent).toBe("Rails");
    expect(screen.getByRole("button", { name: /Effacer|Réinitialiser/ })).toBeTruthy();
  });

  it("keeps the subject when a search is sent", () => {
    renderWithI18n(
      <FeedFilters subjects={subjects} params={{ page: 3, limit: 20, subject: "rails" }} />,
    );
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: " n+1 " } });
    fireEvent.click(screen.getByRole("button", { name: "Rechercher" }));
    const href = push.mock.calls[0]![0] as string;
    expect(href).toContain("subject=rails");
    expect(href).toContain("q=n%2B1");
    expect(href).not.toContain("page=3");
  });

  it("chooses between everything, requests and projects, and keeps the search", () => {
    renderWithI18n(<FeedFilters subjects={subjects} params={{ page: 2, limit: 15, q: "map" }} />);
    const links = within(types()).getAllByRole("link");
    expect(links.map((link) => [link.textContent, link.getAttribute("href")])).toEqual([
      ["Tout", "/feed?q=map"],
      ["Demandes", "/feed?type=requests&q=map"],
      ["Projets", "/feed?type=projects&q=map"],
    ]);
    expect(links.map((link) => link.getAttribute("aria-current"))).toEqual(["page", null, null]);
  });

  it("with a subject or a tag, lists requests, and projects let go of it", async () => {
    renderWithI18n(
      <FeedFilters
        subjects={subjects}
        params={{ page: 1, limit: 15, subject: "rails", tag: "async" }}
      />,
    );
    const links = within(types()).getAllByRole("link");
    expect(links.map((link) => [link.textContent, link.getAttribute("href")])).toEqual([
      ["Demandes", "/feed?subject=rails&tag=async"],
      ["Projets", "/feed?type=projects"],
    ]);
    expect(links[0]!.getAttribute("aria-current")).toBe("page");
    cleanup();

    renderWithI18n(
      <FeedFilters subjects={subjects} params={{ page: 1, limit: 15, type: "projects" }} />,
    );
    await userEvent.click(screen.getByRole("button", { name: /Filtrer par matière/ }));
    expect(screen.getAllByRole("menuitem")[1]!.getAttribute("href")).toBe("/feed?subject=react");
  });

  it("filters requests by state, and stays among them when it is taken off", () => {
    renderWithI18n(<FeedFilters subjects={subjects} params={{ page: 2, limit: 15, q: "hook" }} />);
    const links = () => within(states()!).getAllByRole("link");
    const seen = () => links().map((link) => [link.textContent, link.getAttribute("href")]);
    expect(seen()).toEqual([
      ["Toutes", "/feed?q=hook"],
      ["Ouvertes", "/feed?state=open&q=hook"],
      ["Sans réponse", "/feed?state=unanswered&q=hook"],
      ["Urgentes", "/feed?state=urgent&q=hook"],
      ["Résolues", "/feed?state=resolved&q=hook"],
    ]);
    expect(links().map((link) => link.getAttribute("aria-current"))).toEqual(["page", null, null, null, null]);
    cleanup();

    renderWithI18n(
      <FeedFilters subjects={subjects} params={{ page: 1, limit: 15, state: "unanswered" }} />,
    );
    expect(links().map((link) => link.getAttribute("aria-current"))).toEqual([null, null, "page", null, null]);
    expect(seen()[0]).toEqual(["Toutes", "/feed?type=requests"]);
    // "Tout" and "Projets" let go of the state.
    expect(
      within(types()).getAllByRole("link").map((link) => [link.textContent, link.getAttribute("href")]),
    ).toEqual([
      ["Tout", "/feed"],
      ["Demandes", "/feed?state=unanswered"],
      ["Projets", "/feed?type=projects"],
    ]);
    expect(screen.getByRole("button", { name: "Effacer les filtres" })).toBeTruthy();
  });

  it("combines a state with a subject, and has none for projects", () => {
    renderWithI18n(
      <FeedFilters subjects={subjects} params={{ page: 1, limit: 15, subject: "rails", state: "urgent" }} />,
    );
    const links = within(states()!).getAllByRole("link");
    expect(links[0]!.getAttribute("href")).toBe("/feed?subject=rails");
    expect(links[4]!.getAttribute("href")).toBe("/feed?subject=rails&state=resolved");
    cleanup();
    renderWithI18n(<FeedFilters subjects={subjects} params={{ page: 1, limit: 15, type: "projects" }} />);
    expect(states()).toBeNull();
  });

  it("offers \"for you\" to a member, as a list that nothing narrows", async () => {
    renderWithI18n(<FeedFilters subjects={subjects} params={{ page: 1, limit: 15, subject: "rails", q: "n+1" }} signedIn />);
    const link = within(states()!).getByRole("link", { name: "Pour vous" });
    expect(link.getAttribute("href")).toBe("/feed?state=for_you");
    cleanup();

    renderWithI18n(<FeedFilters subjects={subjects} params={{ page: 2, limit: 15, state: "for_you" }} signedIn />);
    const links = within(states()!).getAllByRole("link");
    expect(links.map((one) => [one.textContent, one.getAttribute("href"), one.getAttribute("aria-current")])).toEqual([
      ["Toutes", "/feed?type=requests", null],
      ["Pour vous", "/feed?state=for_you", "page"],
      ["Ouvertes", "/feed?state=open", null],
      ["Sans réponse", "/feed?state=unanswered", null],
      ["Urgentes", "/feed?state=urgent", null],
      ["Résolues", "/feed?state=resolved", null],
    ]);
    // A subject or a search leaves it.
    await userEvent.click(screen.getByRole("button", { name: "Filtrer par matière : Toutes les matières" }));
    expect(screen.getAllByRole("menuitem")[1]!.getAttribute("href")).toBe("/feed?subject=react");
    cleanup();
    renderWithI18n(<FeedFilters subjects={subjects} params={{ page: 1, limit: 15, state: "for_you" }} signedIn />);
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "hook" } });
    fireEvent.click(screen.getByRole("button", { name: "Rechercher" }));
    expect(push.mock.calls[0]![0]).toBe("/feed?type=requests&q=hook");
  });
});
