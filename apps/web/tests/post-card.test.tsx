import { describe, it, expect, vi, afterEach } from "vitest";
import { cleanup, screen, within } from "@testing-library/react";

import { PostCard, type PostCardLabels } from "@/components/features/post-card";
import { renderWithI18n } from "./i18n-test-utils";

vi.mock("@/i18n/navigation", () => ({
  Link: ({
    children,
    href,
    ...props
  }: {
    children: React.ReactNode;
    href: string;
  }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

vi.mock("@/components/features/post-social-actions", () => ({
  PostSocialActions: () => <div data-testid="post-social-actions" />,
}));

afterEach(() => {
  cleanup();
});

const labels: PostCardLabels = {
  author: (authorId) => `Auteur : ${authorId}`,
  formatDate: () => "26 mai 2026, 14:30",
  responsesCount: (count) => `${count} réponses`,
  likesCount: (count) => `${count} likes`,
  urgent: "Urgent",
  resolved: "Résolue",
  inDiscussion: "En discussion",
  filterByTagAria: (tag) => `Filtrer par ${tag}`,
  forProject: (title) => `Pour le projet : ${title}`,
};

describe("PostCard", () => {
  it("links to the project the request is for", () => {
    renderWithI18n(
      <PostCard
        item={{
          id: "req-1",
          title: "Review my map",
          authorId: "bob",
          createdAt: "2026-05-26T12:30:00.000Z",
          project: { id: "p-1", title: "Bike map" },
        }}
        labels={labels}
      />,
    );
    const link = screen.getByRole("link", { name: "Pour le projet : Bike map" });
    expect(link.getAttribute("href")).toBe("/projects/p-1");
  });

  it("leaves the author out when only an account id is known", () => {
    renderWithI18n(
      <PostCard
        item={{
          id: "req-1",
          title: "Mon index n'est pas utilisé",
          authorId: "7cc5b34a-a7d8-403a-a53c-6f8dfa2890dd",
          createdAt: "2026-05-26T12:30:00.000Z",
        }}
        labels={labels}
      />,
    );
    expect(screen.queryByText(/7cc5b34a/)).toBeNull();
    expect(screen.queryByText(/Auteur/)).toBeNull();
  });

  it("renders title link, metadata, subject, tags, and stats", () => {
    renderWithI18n(
      <PostCard
        item={{
          id: "req-1",
          title: "Aide sur les promesses JS",
          authorId: "bob",
          createdAt: "2026-01-15T10:30:00.000Z",
          body: "Je n'arrive pas à chaîner mes promesses correctement.",
          tags: ["javascript", "async"],
          urgent: true,
          status: "open",
          responsesCount: 2,
          likesCount: 5,
          subject: {
            id: "sub-1",
            name: "JavaScript",
            slug: "javascript",
            icon: "fa-js",
            accentColor: "#f7df1e",
          },
        }}
        labels={labels}
      />,
    );

    const card = screen.getByTestId("post-card");
    const link = within(card).getByRole("link", {
      name: "Aide sur les promesses JS",
    });
    expect(link.getAttribute("href")).toBe("/requests/req-1");
    expect(screen.getByText(/Auteur : bob/i)).toBeTruthy();
    expect(screen.getByText("JavaScript")).toBeTruthy();
    expect(screen.getByText("#javascript")).toBeTruthy();
    expect(screen.getByText("Urgent")).toBeTruthy();
    expect(
      within(card).getByRole("link", { name: "2 réponses" }).getAttribute("href"),
    ).toBe("/requests/req-1");
    expect(screen.getByText("5 likes")).toBeTruthy();
  });

  it("shows the author's display name instead of the raw id", () => {
    renderWithI18n(
      <PostCard
        item={{
          id: "req-3",
          title: "Question Rails",
          authorId: "3e08ba07-bc82-4d47-a3f8-bca99c378c80",
          authorProfileId: "3e08ba07-bc82-4d47-a3f8-bca99c378c80",
          authorDisplayName: "Ada Lovelace",
          createdAt: "2026-01-16T10:30:00.000Z",
        }}
        labels={labels}
      />,
    );
    expect(screen.getByText("Auteur : Ada Lovelace")).toBeTruthy();
    expect(screen.queryByText(/3e08ba07/)).toBeNull();
  });

  it("uses compact layout without body preview", () => {
    renderWithI18n(
      <PostCard
        compact
        item={{
          id: "req-2",
          title: "Question SQL",
          authorId: "alice",
          createdAt: "2026-01-14T08:00:00.000Z",
          body: "Corps qui ne doit pas apparaître en compact.",
        }}
        labels={labels}
      />,
    );

    expect(screen.getByTestId("post-card-compact")).toBeTruthy();
    expect(screen.queryByText(/Corps qui ne doit pas/i)).toBeNull();
  });
});
