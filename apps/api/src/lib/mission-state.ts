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
function dayIsOver(day: Date | null, now: Date): boolean {
  return day !== null && dayFormat.format(now) > dayFormat.format(day);
}

export function missionHasEnded(endsAt: Date | null, now = new Date()): boolean {
  return dayIsOver(endsAt, now);
}

/** The last day to apply has passed (slice 9). */
export function deadlineHasPassed(applyBy: Date | null, now = new Date()): boolean {
  return dayIsOver(applyBy, now);
}

/** Two dates of a mission compare by day, not by hour. */
export function isLaterDay(date: Date, other: Date): boolean {
  return dayFormat.format(date) > dayFormat.format(other);
}

/** Same rule as {@link dayIsOver}, in SQL. */
function dayOver(column: typeof missions.endsAt | typeof missions.applyBy): SQL {
  return and(
    isNotNull(column),
    sql`(${column} at time zone ${TIME_ZONE})::date < (now() at time zone ${TIME_ZONE})::date`,
  )!;
}

/** Same rule as {@link missionHasEnded}, in SQL. */
export const endedMission = (): SQL => dayOver(missions.endsAt);

/** Same rule as {@link deadlineHasPassed}, in SQL. */
export const deadlinePassed = (): SQL => dayOver(missions.applyBy);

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
    not(deadlinePassed()),
    placeFree(),
  )!;
}

/** Why a mission takes no application, or null when it does. */
export function closedReason(
  mission: Pick<MissionRow, "status" | "endsAt" | "applyBy" | "places" | "hiddenAt">,
  acceptedCount: number,
  now = new Date(),
): MissionClosedReason | null {
  if (mission.hiddenAt || mission.status === "completed" || mission.status === "cancelled") {
    return "closed";
  }
  if (missionHasEnded(mission.endsAt, now)) return "ended";
  if (mission.status === "in_progress") return "started";
  // Before `full`: a place that becomes free opens nothing once the date has passed.
  if (deadlineHasPassed(mission.applyBy, now)) return "deadline";
  if (acceptedCount >= mission.places) return "full";
  return null;
}
