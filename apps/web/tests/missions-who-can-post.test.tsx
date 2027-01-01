/** Who sees the button to post a mission, and what the others read instead. */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, screen } from "@testing-library/react";
import { createTranslator } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";

import { MissionBoard } from "@/components/features/mission-board";
import { MissionsListContent } from "@/components/features/missions-list-content";
import { canPostMissions } from "@/lib/mission-roles";
import fr from "../messages/fr.json";
import { renderWithI18n } from "./i18n-test-utils";

vi.mock("@/i18n/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
  Link: ({ href, children }: { href: string; children: React.ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));
vi.mock("next-intl/server", () => ({
  getTranslations: async (namespace: string) =>
    createTranslator({ locale: "fr", messages: fr as never, namespace: namespace as never }),
}));
vi.mock("@/components/features/push-toggle", () => ({ PushToggle: () => null }));

afterEach(cleanup);

it("is the rule of the API: mentors and admins", () => {
  expect((["student", "mentor", "admin"] as const).filter(canPostMissions)).toEqual([
    "mentor",
    "admin",
  ]);
});

const showList = async (canPost: boolean | null) =>
  renderWithI18n(
    await MissionsListContent({
      items: [],
      error: null,
      params: {},
      canPost,
      skills: [],
      waiting: 0,
      alerts: [],
      newCount: 0,
    }),
  );
const showBoard = async (canPost: boolean | null) =>
  renderWithI18n(
    <QueryClientProvider client={new QueryClient()}>
      <MissionBoard authored={[]} applications={[]} canPost={canPost} />
    </QueryClientProvider>,
  );

describe.each([
  ["the list", showList],
  ["the board", showBoard],
])("%s", (_name, show) => {
  const button = () => screen.queryByRole("link", { name: "Publier une mission" });
  const reason = () => screen.queryByTestId("missions-who-can-post");

  it("has the button for who can post, and no reason", async () => {
    await show(true);
    expect(button()?.getAttribute("href")).toBe("/missions/new");
    expect(reason()).toBeNull();
  });

  it("says why there is no button", async () => {
    await show(false);
    expect(button()).toBeNull();
    expect(reason()?.textContent).toBe(
      "Seuls les mentors et les admins peuvent publier une mission. C’est un admin qui donne le rôle de mentor.",
    );
  });

  it("claims nothing when the role could not be loaded", async () => {
    await show(null);
    expect(button()).toBeNull();
    expect(reason()).toBeNull();
  });
});
