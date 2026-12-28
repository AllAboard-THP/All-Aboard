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
    const links = within(screen.getByRole("navigation")).getAllByRole("link");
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
    const links = within(screen.getByRole("navigation")).getAllByRole("link");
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
});
