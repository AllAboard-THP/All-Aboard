import { eq } from "drizzle-orm";
import type { HelpRequestPushEvent, HelpRequestPushPayload } from "@allaboard/types";

import { isUuid } from "../auth/passkey/config.js";
import type { AppDatabase } from "../db/client.js";
import { helpRequests, users } from "../db/schema.js";
import { canSendWith, loadBlockState } from "./chat-safety.js";
import { getPushSender, pushLog, pushToUser } from "./push.js";
import { authorProfileFor, loadAuthorProfiles } from "./user-profile.js";

/**
 * Web push about help requests (Docs/product/help-requests.md). Same browsers
 * and keys as the chat. The payload never carries the text of the reply.
 */

/** At most one push per request, event and person who replies in this window. */
export const REPLY_PUSH_INTERVAL_MS = 15 * 60 * 1000;
/** Above this many entries, the ones that no longer hold anything back are dropped. */
const REMEMBERED_MAX = 1000;
const lastPushAt = new Map<string, number>();

/** Test helper: forgets who was told recently. */
export function resetHelpRequestPushForTests(): void {
  lastPushAt.clear();
}

export type ReplyPushOutcome =
  | "sent"
  | "error"
  | "off"
  | "hidden"
  | "own_reply"
  | "no_account"
  | "option_off"
  | "blocked"
  | "throttled"
  | "no_subscription";

/** The fields of a `responses` row that matter here. */
export type ReplyPushInput = {
  helpRequestId: string;
  authorId: string;
  flaggedForModeration: boolean;
};

/**
 * Tells the author of a request that a reply can be read. Call it each time a
 * reply becomes visible. Never throws: the reply itself is already saved.
 */
export function notifyReply(
  db: AppDatabase,
  reply: ReplyPushInput,
  now = Date.now(),
): Promise<ReplyPushOutcome> {
  return notify(db, "reply", reply, now);
}

/** Tells who replied that it helped the author. Never throws: the mark is already saved. */
export function notifyHelpful(
  db: AppDatabase,
  reply: ReplyPushInput,
  now = Date.now(),
): Promise<ReplyPushOutcome> {
  return notify(db, "helpful", reply, now);
}

async function notify(
  db: AppDatabase,
  event: HelpRequestPushEvent,
  reply: ReplyPushInput,
  now: number,
): Promise<ReplyPushOutcome> {
  const about = `help_request.${event} request=${reply.helpRequestId}`;
  try {
    const { outcome, detail } = await decideAndSend(db, event, reply, now);
    pushLog(`${about} outcome=${outcome}${detail ? ` ${detail}` : ""}`);
    return outcome;
  } catch (error) {
    pushLog(`${about} error=${error instanceof Error ? error.message : String(error)}`);
    return "error";
  }
}

async function decideAndSend(
  db: AppDatabase,
  event: HelpRequestPushEvent,
  { helpRequestId, authorId: replierId, flaggedForModeration }: ReplyPushInput,
  now: number,
): Promise<{ outcome: ReplyPushOutcome; detail?: string }> {
  if (!getPushSender()) return { outcome: "off" };
  if (flaggedForModeration) return { outcome: "hidden" };
  const key = `${event}:${helpRequestId}:${replierId}`;
  const last = lastPushAt.get(key);
  if (last !== undefined && now - last < REPLY_PUSH_INTERVAL_MS) return { outcome: "throttled" };

  const [request] = await db
    .select({
      title: helpRequests.title,
      authorId: helpRequests.authorId,
      flagged: helpRequests.flaggedForModeration,
      deletedAt: helpRequests.deletedAt,
    })
    .from(helpRequests)
    .where(eq(helpRequests.id, helpRequestId))
    .limit(1);
  if (!request || request.flagged || request.deletedAt) return { outcome: "hidden" };
  if (request.authorId === replierId) return { outcome: "own_reply" };
  // `author_id` is text: an old row may hold an email or a short name (migration 0049).
  if (!isUuid(request.authorId) || !isUuid(replierId)) return { outcome: "no_account" };

  // A reply goes to who asked; the news that it helped goes to who replied.
  const [recipientId, actorId] =
    event === "reply" ? [request.authorId, replierId] : [replierId, request.authorId];
  const [recipient] = await db
    .select({ wanted: users.notifyOnComment })
    .from(users)
    .where(eq(users.id, recipientId))
    .limit(1);
  if (!recipient) return { outcome: "no_account" };
  if (!recipient.wanted) return { outcome: "option_off" };
  if (!canSendWith(await loadBlockState(db, actorId, recipientId))) return { outcome: "blocked" };

  const actor = authorProfileFor(await loadAuthorProfiles(db, [actorId]), actorId);
  const payload: HelpRequestPushPayload = {
    type: "help_request",
    helpRequestId,
    requestTitle: request.title,
    event,
    ...(actor ? { actorName: actor.displayName } : {}),
    url: `/requests/${helpRequestId}`,
  };
  return pushToUser(db, recipientId, payload, now, () => {
    if (lastPushAt.size >= REMEMBERED_MAX) {
      for (const [old, at] of lastPushAt) {
        if (now - at >= REPLY_PUSH_INTERVAL_MS) lastPushAt.delete(old);
      }
    }
    lastPushAt.set(key, now);
  });
}
