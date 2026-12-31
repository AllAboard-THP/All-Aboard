import { and, eq, inArray } from "drizzle-orm";
import webpush from "web-push";
import { z } from "zod";
import type {
  HelpRequestPushPayload,
  MessageKind,
  MissionPushPayload,
  PushNotificationPayload,
} from "@allaboard/types";

import type { AppDatabase } from "../db/client.js";
import { pushSubscriptions } from "../db/schema.js";
import { isUserWatchingConversation } from "./chat-broadcast.js";
import { canSendWith, loadBlockState } from "./chat-safety.js";
import { loadOtherParticipant } from "./conversations.js";
import { isOpenForBoth } from "./message-requests.js";

/**
 * #241 lot 3 — web push for the chat. The payload never carries message
 * text: lock screens show it. Spec: Docs/product/messaging-essentials.md 3.3.
 * `pushToUser` also serves missions (services/mission-push.ts).
 */

export type PushConfig = {
  publicKey: string;
  privateKey: string;
  subject: string;
};

function readEnv(name: string): string | undefined {
  const value = process.env[name]?.trim();
  return value ? value : undefined;
}

/** Null (push off) unless all three VAPID variables are set. */
export function readPushConfig(): PushConfig | null {
  const publicKey = readEnv("VAPID_PUBLIC_KEY");
  const privateKey = readEnv("VAPID_PRIVATE_KEY");
  const subject = readEnv("VAPID_SUBJECT");
  if (!publicKey || !privateKey || !subject) return null;
  return { publicKey, privateKey, subject };
}

/**
 * Push services the API may call. The endpoint comes from the browser, so an
 * open list would let anyone make the API post to any URL (SSRF).
 */
const PUSH_HOST_SUFFIXES = [
  "fcm.googleapis.com",
  "android.googleapis.com",
  "push.services.mozilla.com",
  "notify.windows.com",
  "push.apple.com",
];

export function isAllowedPushEndpoint(endpoint: string): boolean {
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.port || url.username || url.password) return false;
  const host = url.hostname.toLowerCase();
  return PUSH_HOST_SUFFIXES.some((suffix) => host === suffix || host.endsWith(`.${suffix}`));
}

export const pushSubscriptionBodySchema = z
  .object({
    endpoint: z.string().max(2048).refine(isAllowedPushEndpoint, "push_endpoint_not_allowed"),
    // `PushSubscription.toJSON()` always includes it (null in Chrome and Firefox). Not stored.
    expirationTime: z.number().nullable().optional(),
    keys: z
      .object({
        p256dh: z.string().min(1).max(256),
        auth: z.string().min(1).max(64),
      })
      .strict(),
  })
  .strict();

export const pushUnsubscribeBodySchema = z.object({ endpoint: z.string().max(2048) }).strict();

/** One browser, owned by the latest user who subscribed from it. */
export async function savePushSubscription(
  db: AppDatabase,
  userId: string,
  body: z.infer<typeof pushSubscriptionBodySchema>,
  userAgent: string | undefined,
): Promise<void> {
  const values = {
    userId,
    endpoint: body.endpoint,
    p256dh: body.keys.p256dh,
    auth: body.keys.auth,
    userAgent: userAgent?.slice(0, 300) ?? null,
  };
  pushLog(`subscribed user=${userId} host=${safeHost(body.endpoint)}`);
  await db
    .insert(pushSubscriptions)
    .values(values)
    .onConflictDoUpdate({ target: pushSubscriptions.endpoint, set: values });
}

export async function deletePushSubscription(
  db: AppDatabase,
  userId: string,
  endpoint: string,
): Promise<void> {
  await db
    .delete(pushSubscriptions)
    .where(and(eq(pushSubscriptions.userId, userId), eq(pushSubscriptions.endpoint, endpoint)));
}

/**
 * One line per push decision in the API logs (Fastify runs with logger off).
 * Ids and status codes only: never the message text or the endpoint token.
 */
export function pushLog(line: string): void {
  if (process.env.VITEST) return;
  console.info(`push: ${line}`);
}

export type PushTarget = { endpoint: string; keys: { p256dh: string; auth: string } };
export type PushResult = "sent" | "gone" | "failed";

export interface PushSender {
  send(target: PushTarget, payload: string): Promise<PushResult>;
}

/** Sends with web-push (VAPID, aes128gcm). 404 and 410 mean the browser left. */
export function createWebPushSender(config: PushConfig): PushSender {
  return {
    async send(target, payload) {
      try {
        await webpush.sendNotification(target, payload, {
          vapidDetails: {
            subject: config.subject,
            publicKey: config.publicKey,
            privateKey: config.privateKey,
          },
          TTL: 60 * 60,
          urgency: "normal",
          contentEncoding: "aes128gcm",
        });
        return "sent";
      } catch (error) {
        const { statusCode: status, body } = error as { statusCode?: number; body?: unknown };
        if (status === 404 || status === 410) return "gone";
        const host = safeHost(target.endpoint);
        const detail = typeof body === "string" ? body.slice(0, 200).replace(/\s+/g, " ") : "";
        const reason = status ?? (error instanceof Error ? error.message : String(error));
        pushLog(`send failed host=${host} status=${reason} ${detail}`.trim());
        return "failed";
      }
    },
  };
}

function safeHost(endpoint: string): string {
  try {
    return new URL(endpoint).hostname;
  } catch {
    return "invalid";
  }
}

let sender: PushSender | null | undefined;

/** The configured sender, or null when push is off. */
export function getPushSender(): PushSender | null {
  if (sender === undefined) {
    const config = readPushConfig();
    sender = config ? createWebPushSender(config) : null;
  }
  return sender;
}

/** Test helper: a fake sender, or `undefined` to read the environment again. */
export function setPushSenderForTests(next: PushSender | null | undefined): void {
  sender = next;
  lastPushAt.clear();
}

/** At most one push per recipient and conversation in this window. */
export const PUSH_INTERVAL_MS = 2 * 60 * 1000;
const lastPushAt = new Map<string, number>();

export type ChatActivity = "message" | "annotation" | "reply";

export type ChatActivityInput = {
  conversationId: string;
  senderId: string;
  senderName: string;
  activity: ChatActivity;
  messageKind: MessageKind;
};

export type PushOutcome =
  | "sent"
  | "error"
  | "off"
  | "no_recipient"
  | "option_off"
  | "blocked"
  | "request"
  | "watching"
  | "throttled"
  | "no_subscription";

/**
 * Tells the other participant about new activity in a conversation, unless
 * push is off, they turned the option off, a block holds, the message waits as
 * a request, they have the conversation open, or they got a push for it less
 * than 2 minutes ago. Subscriptions the push service reports as gone are
 * deleted. Never throws.
 */
export async function notifyChatActivity(
  db: AppDatabase,
  input: ChatActivityInput,
  now = Date.now(),
): Promise<PushOutcome> {
  try {
    const { outcome, detail } = await decideAndSend(db, input, now);
    pushLog(`${input.activity} conversation=${input.conversationId} outcome=${outcome}${detail ? ` ${detail}` : ""}`);
    return outcome;
  } catch (error) {
    pushLog(`${input.activity} conversation=${input.conversationId} error=${error instanceof Error ? error.message : String(error)}`);
    return "error";
  }
}

async function decideAndSend(
  db: AppDatabase,
  input: ChatActivityInput,
  now = Date.now(),
): Promise<{ outcome: PushOutcome; detail?: string }> {
  if (!getPushSender()) return { outcome: "off" };
  const recipient = await loadOtherParticipant(db, input.conversationId, input.senderId);
  if (!recipient) return { outcome: "no_recipient" };
  if (!recipient.notifyOnMessage) return { outcome: "option_off" };
  if (!canSendWith(await loadBlockState(db, input.senderId, recipient.id))) return { outcome: "blocked" };
  if (!(await isOpenForBoth(db, input.conversationId))) return { outcome: "request" };
  if (isUserWatchingConversation(input.conversationId, recipient.id)) return { outcome: "watching" };
  const key = `${recipient.id}:${input.conversationId}`;
  const last = lastPushAt.get(key);
  if (last !== undefined && now - last < PUSH_INTERVAL_MS) return { outcome: "throttled" };

  const payload: PushNotificationPayload = {
    type: "chat",
    conversationId: input.conversationId,
    senderName: input.senderName,
    activity: input.activity,
    messageKind: input.messageKind,
    url: `/messages/${input.conversationId}`,
  };
  return pushToUser(db, recipient.id, payload, now, () => lastPushAt.set(key, now));
}

/**
 * Sends to every browser of a member. Subscriptions the push service reports as
 * gone are deleted. `onSending` runs only when there is a browser to tell.
 */
export async function pushToUser(
  db: AppDatabase,
  userId: string,
  payload: PushNotificationPayload | MissionPushPayload | HelpRequestPushPayload,
  now: number,
  onSending: () => void,
): Promise<{ outcome: "off" | "no_subscription" | "sent"; detail?: string }> {
  const push = getPushSender();
  if (!push) return { outcome: "off" };
  const targets = await db
    .select()
    .from(pushSubscriptions)
    .where(eq(pushSubscriptions.userId, userId));
  if (targets.length === 0) return { outcome: "no_subscription" };
  onSending();

  const body = JSON.stringify(payload);
  const results = await Promise.all(
    targets.map(async (t) => ({
      id: t.id,
      result: await push.send({ endpoint: t.endpoint, keys: { p256dh: t.p256dh, auth: t.auth } }, body),
    })),
  );
  const gone = results.filter((r) => r.result === "gone").map((r) => r.id);
  if (gone.length > 0) {
    await db.delete(pushSubscriptions).where(inArray(pushSubscriptions.id, gone));
  }
  const sent = results.filter((r) => r.result === "sent").map((r) => r.id);
  if (sent.length > 0) {
    await db
      .update(pushSubscriptions)
      .set({ lastUsedAt: new Date(now) })
      .where(inArray(pushSubscriptions.id, sent));
  }
  const failed = results.length - sent.length - gone.length;
  return {
    outcome: "sent",
    detail: `targets=${results.length} delivered=${sent.length} gone=${gone.length} failed=${failed}`,
  };
}
