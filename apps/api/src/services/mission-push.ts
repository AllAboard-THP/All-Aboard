import { eq } from "drizzle-orm";
import type { MissionPushPayload } from "@allaboard/types";

import type { AppDatabase } from "../db/client.js";
import { users } from "../db/schema.js";
import { membersToAlert } from "../lib/mission-alerts.js";
import { canSendWith, loadBlockState } from "./chat-safety.js";
import { getPushSender, pushLog, pushToUser } from "./push.js";

/**
 * Web push about missions (Docs/product/missions.md, slices 6 to 11). Same browsers and
 * keys as the chat. The payload never carries a message or a comment, and does
 * not say whether an answer is a yes or a no: lock screens show it.
 */

/** At most one push per recipient, mission and event in this window. The counts say the rest. */
export const MISSION_PUSH_INTERVAL_MS = 15 * 60 * 1000;
/** Above this many entries, the ones that no longer hold anything back are dropped. */
const REMEMBERED_MAX = 1000;
const lastPushAt = new Map<string, number>();

/** Alerts about new missions one member gets in a rolling 24 hours (decision 18). */
export const MISSION_ALERTS_PER_DAY = 3;
const DAY_MS = 24 * 60 * 60 * 1000;
/** When each member was last alerted. In memory, like the rest: the count in the app has no limit. */
const alertedAt = new Map<string, number[]>();

function alertsToday(memberId: string, now: number): number[] {
  return (alertedAt.get(memberId) ?? []).filter((at) => now - at < DAY_MS);
}

/** Test helper: forgets who was told recently. */
export function resetMissionPushForTests(): void {
  lastPushAt.clear();
  alertedAt.clear();
}

/** Events that say who did it. The others would say more than a locked screen should. */
const NAMED: ReadonlySet<MissionPushPayload["event"]> = new Set([
  "application",
  "deliverable",
  "left",
  "invited",
  "joined",
]);

export type MissionPushInput = {
  event: MissionPushPayload["event"];
  mission: { id: string; title: string; hiddenAt: Date | null };
  recipientId: string;
  /** Who did it. Their name is only sent for {@link NAMED}. */
  actor: { id: string; name: string };
  /** `published` only: labels of the skills that match the alerts of the recipient. */
  skills?: string[];
};

export type MissionPushOutcome =
  | "sent"
  | "error"
  | "off"
  | "hidden"
  | "option_off"
  | "blocked"
  | "throttled"
  | "daily_limit"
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
  recipients: Pick<MissionPushInput, "recipientId" | "skills">[],
  input: Omit<MissionPushInput, "recipientId" | "skills">,
): Promise<void> {
  for (let start = 0; start < recipients.length; start += TOLD_AT_ONCE) {
    await Promise.all(
      recipients
        .slice(start, start + TOLD_AT_ONCE)
        .map((recipient) => notifyMission(db, { ...input, ...recipient })),
    );
  }
}

/** A mission was published: tells the members with an alert on one of its skills. Never throws. */
export async function announceMission(
  db: AppDatabase,
  mission: MissionPushInput["mission"] & { authorId: string },
  skillIds: string[],
): Promise<void> {
  if (!getPushSender()) return;
  try {
    const { authorId, ...about } = mission;
    await notifyMissionMembers(db, await membersToAlert(db, skillIds, authorId), {
      event: "published",
      mission: about,
      actor: { id: authorId, name: "" },
    });
  } catch (error) {
    pushLog(
      `mission.published mission=${mission.id} error=${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

async function decideAndSend(
  db: AppDatabase,
  { event, mission, recipientId, actor, skills }: MissionPushInput,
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

  const alert = event === "published";
  if (alert && alertsToday(recipientId, now).length >= MISSION_ALERTS_PER_DAY) {
    return { outcome: "daily_limit" };
  }

  const payload: MissionPushPayload = {
    type: "mission",
    missionId: mission.id,
    missionTitle: mission.title,
    event,
    ...(NAMED.has(event) ? { actorName: actor.name } : {}),
    ...(alert && skills ? { skills } : {}),
    // Something to read before answering: the mission itself.
    url: alert || event === "invited" ? `/missions/${mission.id}` : "/dashboard/missions",
  };
  return pushToUser(db, recipientId, payload, now, () => {
    if (lastPushAt.size >= REMEMBERED_MAX) {
      for (const [old, at] of lastPushAt) {
        if (now - at >= MISSION_PUSH_INTERVAL_MS) lastPushAt.delete(old);
      }
    }
    lastPushAt.set(key, now);
    if (alert) {
      if (alertedAt.size >= REMEMBERED_MAX) {
        for (const member of alertedAt.keys()) {
          if (alertsToday(member, now).length === 0) alertedAt.delete(member);
        }
      }
      alertedAt.set(recipientId, [...alertsToday(recipientId, now), now]);
    }
  });
}
