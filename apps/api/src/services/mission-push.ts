import { eq } from "drizzle-orm";
import type { MissionPushPayload } from "@allaboard/types";

import type { AppDatabase } from "../db/client.js";
import { users } from "../db/schema.js";
import { canSendWith, loadBlockState } from "./chat-safety.js";
import { getPushSender, pushLog, pushToUser } from "./push.js";

/**
 * Web push about missions (Docs/product/missions.md, slices 6 and 7). Same browsers and
 * keys as the chat. The payload never carries a message or a comment, and does
 * not say whether an answer is a yes or a no: lock screens show it.
 */

/** At most one push per recipient, mission and event in this window. The counts say the rest. */
export const MISSION_PUSH_INTERVAL_MS = 15 * 60 * 1000;
/** Above this many entries, the ones that no longer hold anything back are dropped. */
const REMEMBERED_MAX = 1000;
const lastPushAt = new Map<string, number>();

/** Test helper: forgets who was told recently. */
export function resetMissionPushForTests(): void {
  lastPushAt.clear();
}

export type MissionPushInput = {
  event: MissionPushPayload["event"];
  mission: { id: string; title: string; hiddenAt: Date | null };
  recipientId: string;
  /** Who did it. Their name is only sent when they apply, deliver or leave. */
  actor: { id: string; name: string };
};

export type MissionPushOutcome =
  | "sent"
  | "error"
  | "off"
  | "hidden"
  | "option_off"
  | "blocked"
  | "throttled"
  | "no_subscription";

/** Tells someone what happened on a mission. Never throws: the action itself is already saved. */
export async function notifyMission(
  db: AppDatabase,
  input: MissionPushInput,
  now = Date.now(),
): Promise<MissionPushOutcome> {
  const about = `mission.${input.event} mission=${input.mission.id}`;
  try {
    const { outcome, detail } = await decideAndSend(db, input, now);
    pushLog(`${about} outcome=${outcome}${detail ? ` ${detail}` : ""}`);
    return outcome;
  } catch (error) {
    pushLog(`${about} error=${error instanceof Error ? error.message : String(error)}`);
    return "error";
  }
}

/** Members told at the same time: half of the database connections stay free for requests. */
const TOLD_AT_ONCE = 5;

/** Tells several people the same thing, a few at a time. Never throws. */
export async function notifyMissionMembers(
  db: AppDatabase,
  recipientIds: string[],
  input: Omit<MissionPushInput, "recipientId">,
): Promise<void> {
  for (let start = 0; start < recipientIds.length; start += TOLD_AT_ONCE) {
    await Promise.all(
      recipientIds
        .slice(start, start + TOLD_AT_ONCE)
        .map((recipientId) => notifyMission(db, { ...input, recipientId })),
    );
  }
}

async function decideAndSend(
  db: AppDatabase,
  { event, mission, recipientId, actor }: MissionPushInput,
  now: number,
): Promise<{ outcome: MissionPushOutcome; detail?: string }> {
  if (!getPushSender()) return { outcome: "off" };
  if (mission.hiddenAt) return { outcome: "hidden" };
  const key = `${recipientId}:${mission.id}:${event}`;
  const last = lastPushAt.get(key);
  if (last !== undefined && now - last < MISSION_PUSH_INTERVAL_MS) return { outcome: "throttled" };

  const [recipient] = await db
    .select({ wanted: users.notifyOnMission })
    .from(users)
    .where(eq(users.id, recipientId))
    .limit(1);
  if (!recipient?.wanted) return { outcome: "option_off" };
  if (!canSendWith(await loadBlockState(db, actor.id, recipientId))) return { outcome: "blocked" };

  const named = event === "application" || event === "deliverable" || event === "left";
  const payload: MissionPushPayload = {
    type: "mission",
    missionId: mission.id,
    missionTitle: mission.title,
    event,
    ...(named ? { actorName: actor.name } : {}),
    url: "/dashboard/missions",
  };
  return pushToUser(db, recipientId, payload, now, () => {
    if (lastPushAt.size >= REMEMBERED_MAX) {
      for (const [old, at] of lastPushAt) {
        if (now - at >= MISSION_PUSH_INTERVAL_MS) lastPushAt.delete(old);
      }
    }
    lastPushAt.set(key, now);
  });
}
