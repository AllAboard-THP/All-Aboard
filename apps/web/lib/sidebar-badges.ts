import type { MeBadgesResponse } from "@allaboard/types";

import type { SidebarBadgeCounts } from "@/lib/map-student-dashboard";

export const NO_BADGES: SidebarBadgeCounts = {
  messageCount: 0,
  feedCount: 0,
  dashboardCount: 0,
  projectCount: 0,
  missionCount: 0,
  missionAlertCount: 0,
  crewCount: 0,
};

/** Dashboard badge: up to 2 for answered requests, +1 when messages are unread, max 3. */
export function sidebarBadgesFromCounts({
  unreadMessages,
  answeredHelpRequests,
  projectInvitations,
  // Absent for a moment when the API is older than the site.
  projectApplications = 0,
  projectAnswers = 0,
  missionApplications = 0,
  missionDeliverables = 0,
  missionAnswers = 0,
  missionAlerts = 0,
  missionInvitations = 0,
  connectionRequests = 0,
  connectionAnswers = 0,
}: MeBadgesResponse): SidebarBadgeCounts {
  let dashboardCount = 0;
  if (answeredHelpRequests > 0) dashboardCount += Math.min(answeredHelpRequests, 2);
  if (unreadMessages > 0) dashboardCount += 1;

  return {
    messageCount: unreadMessages,
    feedCount: 0,
    dashboardCount: Math.min(dashboardCount, 3),
    projectCount: projectInvitations + projectApplications + projectAnswers,
    missionCount:
      missionApplications +
      missionDeliverables +
      missionAnswers +
      missionAlerts +
      missionInvitations,
    missionAlertCount: missionAlerts,
    crewCount: connectionRequests + connectionAnswers,
  };
}
