import type { MeBadgesResponse } from "@allaboard/types";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { fetchMeBadges } from "@/lib/api-server";
import { fetchSidebarBadgeCounts } from "@/lib/fetch-sidebar-badges";
import { sidebarBadgesFromCounts } from "@/lib/sidebar-badges";

vi.mock("@/lib/api-server", () => ({
  fetchMeBadges: vi.fn(),
}));

const NOTHING = {
  projectInvitations: 0,
  projectApplications: 0,
  projectAnswers: 0,
  missionApplications: 0,
  missionDeliverables: 0,
  missionAnswers: 0,
  missionAlerts: 0,
  missionInvitations: 0,
  messageRequests: 0,
  connectionRequests: 0,
  connectionAnswers: 0,
};

describe("sidebarBadgesFromCounts", () => {
  it("shows no dashboard badge when nothing is pending", () => {
    expect(
      sidebarBadgesFromCounts({ unreadMessages: 0, answeredHelpRequests: 0, ...NOTHING }),
    ).toEqual({ messageCount: 0, feedCount: 0, dashboardCount: 0, projectCount: 0, missionCount: 0, missionAlertCount: 0, crewCount: 0 });
  });

  it("counts answered requests up to 2 and unread messages as 1, max 3", () => {
    expect(
      sidebarBadgesFromCounts({
        unreadMessages: 7,
        answeredHelpRequests: 1,
        projectInvitations: 2,
        projectApplications: 3,
        projectAnswers: 1,
        missionApplications: 2,
        missionDeliverables: 1,
        missionAnswers: 1,
        missionAlerts: 3,
        missionInvitations: 2,
        messageRequests: 5,
        connectionRequests: 2,
        connectionAnswers: 1,
      }),
    ).toEqual({
      messageCount: 7,
      feedCount: 0,
      dashboardCount: 2,
      projectCount: 6,
      missionCount: 9,
      missionAlertCount: 3,
      crewCount: 3,
    });
    expect(
      sidebarBadgesFromCounts({ unreadMessages: 4, answeredHelpRequests: 12, ...NOTHING }),
    ).toEqual({ messageCount: 4, feedCount: 0, dashboardCount: 3, projectCount: 0, missionCount: 0, missionAlertCount: 0, crewCount: 0 });
    expect(
      sidebarBadgesFromCounts({ unreadMessages: 0, answeredHelpRequests: 5, ...NOTHING }),
    ).toEqual({ messageCount: 0, feedCount: 0, dashboardCount: 2, projectCount: 0, missionCount: 0, missionAlertCount: 0, crewCount: 0 });
  });
});

it("counts what an older API sends", () => {
  const older = { unreadMessages: 0, answeredHelpRequests: 0, projectInvitations: 2 };
  expect(sidebarBadgesFromCounts(older as MeBadgesResponse)).toMatchObject({
    projectCount: 2,
    missionCount: 0,
  });
});

describe("fetchSidebarBadgeCounts", () => {
  beforeEach(() => {
    vi.mocked(fetchMeBadges).mockReset();
  });

  it("maps the /me/badges counters", async () => {
    vi.mocked(fetchMeBadges).mockResolvedValue({
      ok: true,
      data: { unreadMessages: 3, answeredHelpRequests: 1, ...NOTHING, projectInvitations: 1 },
    });
    await expect(fetchSidebarBadgeCounts("token")).resolves.toEqual({
      messageCount: 3,
      feedCount: 0,
      dashboardCount: 2,
      projectCount: 1,
      missionCount: 0,
      missionAlertCount: 0,
      crewCount: 0,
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
      missionCount: 0,
      missionAlertCount: 0,
      crewCount: 0,
    });
  });
});
