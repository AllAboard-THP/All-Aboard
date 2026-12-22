import { fetchMeBadges } from "@/lib/api-server";
import type { SidebarBadgeCounts } from "@/lib/map-student-dashboard";
import { NO_BADGES, sidebarBadgesFromCounts } from "@/lib/sidebar-badges";

export async function fetchSidebarBadgeCounts(
  accessToken: string,
): Promise<SidebarBadgeCounts> {
  const result = await fetchMeBadges(accessToken);
  return result.ok ? sidebarBadgesFromCounts(result.data) : NO_BADGES;
}
