import type { Mission, MissionApplicationStatus } from "@allaboard/types";

/** Statuses with a label in `missions.applicationStatus`. */
export type ShownApplicationStatus = MissionApplicationStatus | "mission_closed";

/** Nobody will answer an application left waiting on a mission that is over: say so. */
export function shownApplicationStatus(
  mission: Pick<Mission, "status">,
  status: MissionApplicationStatus,
): ShownApplicationStatus {
  const over = mission.status === "completed" || mission.status === "cancelled";
  return over && status === "pending" ? "mission_closed" : status;
}
