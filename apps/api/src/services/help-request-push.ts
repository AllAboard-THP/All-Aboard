import { eq } from "drizzle-orm";
import type { HelpRequestPushPayload } from "@allaboard/types";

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

/** At most one push per request and person who replies in this window. */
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
export async function notifyReply(
  db: AppDatabase,
  reply: ReplyPushInput,
  now = Date.now(),
): Promise<ReplyPushOutcome> {
  const about = `help_request.reply request=${reply.helpRequestId}`;
  try {
    const { outcome, detail } = await decideAndSend(db, reply, now);
    pushLog(`${about} outcome=${outcome}${detail ? ` ${detail}` : ""}`);
    return outcome;
  } catch (error) {
    pushLog(`${about} error=${error instanceof Error ? error.message : String(error)}`);
    return "error";
  }
}

async function decideAndSend(
  db: AppDatabase,
  { helpRequestId, authorId: replierId, flaggedForModeration }: ReplyPushInput,
  now: number,
): Promise<{ outcome: ReplyPushOutcome; detail?: string }> {
  if (!getPushSender()) return { outcome: "off" };
  if (flaggedForModeration) return { outcome: "hidden" };
  const key = `${helpRequestId}:${replierId}`;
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

  const [recipient] = await db
    .select({ wanted: users.notifyOnComment })
    .from(users)
    .where(eq(users.id, request.authorId))
    .limit(1);
  if (!recipient) return { outcome: "no_account" };
  if (!recipient.wanted) return { outcome: "option_off" };
  if (!canSendWith(await loadBlockState(db, replierId, request.authorId))) {
    return { outcome: "blocked" };
  }

  const replier = authorProfileFor(await loadAuthorProfiles(db, [replierId]), replierId);
  const payload: HelpRequestPushPayload = {
    type: "help_request",
    helpRequestId,
    requestTitle: request.title,
    event: "reply",
    ...(replier ? { actorName: replier.displayName } : {}),
    url: `/requests/${helpRequestId}`,
  };
  return pushToUser(db, request.authorId, payload, now, () => {
    if (lastPushAt.size >= REMEMBERED_MAX) {
      for (const [old, at] of lastPushAt) {
        if (now - at >= REPLY_PUSH_INTERVAL_MS) lastPushAt.delete(old);
      }
    }
    lastPushAt.set(key, now);
  });
}
