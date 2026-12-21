import type { MeBadgesResponse } from "@allaboard/types";

import { fetchMeBadges } from "@/lib/api-server";
import type { SidebarBadgeCounts } from "@/lib/map-student-dashboard";

const NO_BADGES: SidebarBadgeCounts = {
  messageCount: 0,
  feedCount: 0,
  dashboardCount: 0,
};

/** Dashboard badge: up to 2 for answered requests, +1 when messages are unread, max 3. */
export function sidebarBadgesFromCounts({
  unreadMessages,
  answeredHelpRequests,
}: MeBadgesResponse): SidebarBadgeCounts {
  let dashboardCount = 0;
  if (answeredHelpRequests > 0) dashboardCount += Math.min(answeredHelpRequests, 2);
  if (unreadMessages > 0) dashboardCount += 1;

  return {
    messageCount: unreadMessages,
    feedCount: 0,
    dashboardCount: Math.min(dashboardCount, 3),
  };
}

export async function fetchSidebarBadgeCounts(
  accessToken: string,
): Promise<SidebarBadgeCounts> {
  const result = await fetchMeBadges(accessToken);
  return result.ok ? sidebarBadgesFromCounts(result.data) : NO_BADGES;
}
