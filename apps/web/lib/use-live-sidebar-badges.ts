"use client";

import type { MeBadgesResponse } from "@allaboard/types";

import type { SidebarBadgeCounts } from "@/lib/map-student-dashboard";
import { NO_BADGES, sidebarBadgesFromCounts } from "@/lib/sidebar-badges";
import { useLiveValue } from "@/lib/use-live-value";

async function loadBadges(): Promise<SidebarBadgeCounts | null> {
  const res = await fetch("/api/me/badges", { cache: "no-store", credentials: "include" });
  return res.ok ? sidebarBadgesFromCounts((await res.json()) as MeBadgesResponse) : null;
}

/** Navbar counters: from the server render, then live. */
export function useLiveSidebarBadges(
  initial: SidebarBadgeCounts | undefined,
  enabled: boolean,
): SidebarBadgeCounts {
  return useLiveValue(initial ?? NO_BADGES, loadBadges, enabled);
}
