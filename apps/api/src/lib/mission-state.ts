/**
 * When a mission takes applications (Docs/product/missions.md, slice 2).
 * Computed on read, here and nowhere else.
 */
import { and, eq, inArray, isNotNull, isNull, not, sql, type SQL } from "drizzle-orm";
import type { MissionClosedReason } from "@allaboard/types";
import { missionApplications, missions } from "../db/schema.js";

type MissionRow = typeof missions.$inferSelect;

/** Days of a mission are days in France, like every date of the app. */
const TIME_ZONE = "Europe/Paris";

// Swedish dates are written `2026-12-29`, so they compare as text.
const dayFormat = new Intl.DateTimeFormat("sv-SE", {
  timeZone: TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** The last day counts in full: the form stores its midnight, in UTC. */
export function missionHasEnded(endsAt: Date | null, now = new Date()): boolean {
  return endsAt !== null && dayFormat.format(now) > dayFormat.format(endsAt);
}

/** Same rule as {@link missionHasEnded}, in SQL. */
export function endedMission(): SQL {
  return and(
    isNotNull(missions.endsAt),
    sql`(${missions.endsAt} at time zone ${TIME_ZONE})::date < (now() at time zone ${TIME_ZONE})::date`,
  )!;
}

/** Joinable or running, whatever its dates. */
export function liveMission(): SQL {
  return inArray(missions.status, ["open", "in_progress"]);
}

/** Fewer people accepted than places. */
export function placeFree(): SQL {
  return sql`(select count(*) from ${missionApplications} as other where other.mission_id = ${missions.id} and other.status = 'accepted') < ${missions.places}`;
}

/** Same rule as {@link closedReason} returning null, in SQL. */
export function takesApplications(): SQL {
  return and(
    eq(missions.status, "open"),
    isNull(missions.hiddenAt),
    not(endedMission()),
    placeFree(),
  )!;
}

/** Why a mission takes no application, or null when it does. */
export function closedReason(
  mission: Pick<MissionRow, "status" | "endsAt" | "places" | "hiddenAt">,
  acceptedCount: number,
  now = new Date(),
): MissionClosedReason | null {
  if (mission.hiddenAt || mission.status === "completed" || mission.status === "cancelled") {
    return "closed";
  }
  if (missionHasEnded(mission.endsAt, now)) return "ended";
  if (mission.status === "in_progress") return "started";
  if (acceptedCount >= mission.places) return "full";
  return null;
}
