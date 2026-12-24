import { beforeEach, describe, expect, it, vi } from "vitest";

import { fetchMeBadges } from "@/lib/api-server";
import { fetchSidebarBadgeCounts } from "@/lib/fetch-sidebar-badges";
import { sidebarBadgesFromCounts } from "@/lib/sidebar-badges";

vi.mock("@/lib/api-server", () => ({
  fetchMeBadges: vi.fn(),
}));

describe("sidebarBadgesFromCounts", () => {
  it("shows no dashboard badge when nothing is pending", () => {
    expect(
      sidebarBadgesFromCounts({ unreadMessages: 0, answeredHelpRequests: 0, projectInvitations: 0 }),
    ).toEqual({ messageCount: 0, feedCount: 0, dashboardCount: 0, projectCount: 0 });
  });

  it("counts answered requests up to 2 and unread messages as 1, max 3", () => {
    expect(
      sidebarBadgesFromCounts({ unreadMessages: 7, answeredHelpRequests: 1, projectInvitations: 2 }),
    ).toEqual({ messageCount: 7, feedCount: 0, dashboardCount: 2, projectCount: 2 });
    expect(
      sidebarBadgesFromCounts({ unreadMessages: 4, answeredHelpRequests: 12, projectInvitations: 0 }),
    ).toEqual({ messageCount: 4, feedCount: 0, dashboardCount: 3, projectCount: 0 });
    expect(
      sidebarBadgesFromCounts({ unreadMessages: 0, answeredHelpRequests: 5, projectInvitations: 0 }),
    ).toEqual({ messageCount: 0, feedCount: 0, dashboardCount: 2, projectCount: 0 });
  });
});

describe("fetchSidebarBadgeCounts", () => {
  beforeEach(() => {
    vi.mocked(fetchMeBadges).mockReset();
  });

  it("maps the /me/badges counters", async () => {
    vi.mocked(fetchMeBadges).mockResolvedValue({
      ok: true,
      data: { unreadMessages: 3, answeredHelpRequests: 1, projectInvitations: 1 },
    });
    await expect(fetchSidebarBadgeCounts("token")).resolves.toEqual({
      messageCount: 3,
      feedCount: 0,
      dashboardCount: 2,
      projectCount: 1,
    });
    expect(fetchMeBadges).toHaveBeenCalledWith("token");
  });

  it("falls back to no badges when the API fails", async () => {
    vi.mocked(fetchMeBadges).mockResolvedValue({
      ok: false,
      error: "Badges HTTP 500",
      status: 500,
    });
    await expect(fetchSidebarBadgeCounts("token")).resolves.toEqual({
      messageCount: 0,
      feedCount: 0,
      dashboardCount: 0,
      projectCount: 0,
    });
  });
});
