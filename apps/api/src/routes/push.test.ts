import { randomUUID } from "node:crypto";

import pg from "pg";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { PushConfigResponse, PushNotificationPayload } from "@allaboard/types";

import { buildApp } from "../app";
import { seedUsers } from "../db/seed";
import { pushSubscriptions, users } from "../db/schema";
import {
  resetChatBroadcastHub,
  subscribeToConversation,
} from "../services/chat-broadcast";
import { insertMessage } from "../services/conversations";
import {
  PUSH_INTERVAL_MS,
  isAllowedPushEndpoint,
  notifyChatActivity,
  setPushSenderForTests,
  type PushSender,
} from "../services/push";
import { ensureMigrated } from "../test/ensure-migrated.js";
import { openConversation } from "../test/open-conversation.js";

describe("push endpoint allowlist (#241 lot 3)", () => {
  it("accepts the browsers' push services over https only", () => {
    expect(isAllowedPushEndpoint("https://fcm.googleapis.com/fcm/send/abc")).toBe(true);
    expect(isAllowedPushEndpoint("https://updates.push.services.mozilla.com/wpush/v2/x")).toBe(true);
    expect(isAllowedPushEndpoint("https://web.push.apple.com/QM1")).toBe(true);
    expect(isAllowedPushEndpoint("https://wns2-db5p.notify.windows.com/w/?token=x")).toBe(true);
    expect(isAllowedPushEndpoint("http://fcm.googleapis.com/fcm/send/abc")).toBe(false);
    expect(isAllowedPushEndpoint("https://evil.example/fcm.googleapis.com")).toBe(false);
    expect(isAllowedPushEndpoint("https://fcm.googleapis.com.evil.example/x")).toBe(false);
    expect(isAllowedPushEndpoint("https://localhost/x")).toBe(false);
    expect(isAllowedPushEndpoint("https://fcm.googleapis.com:8443/x")).toBe(false);
    expect(isAllowedPushEndpoint("not a url")).toBe(false);
  });
});

const seedPassword =
  process.env.DEV_SEED_PASSWORD?.trim() ||
  process.env.MVP_LOGIN_PASSWORD?.trim() ||
  "";

describe.skipIf(!process.env.DATABASE_URL || !seedPassword)("chat web push (database)", () => {
  let pool: pg.Pool;
  let db: ReturnType<typeof drizzle>;
  let app: Awaited<ReturnType<typeof buildApp>>;
  const run = randomUUID().slice(0, 8);
  let userCount = 0;
  const previous = {
    pub: process.env.VAPID_PUBLIC_KEY,
    priv: process.env.VAPID_PRIVATE_KEY,
    subject: process.env.VAPID_SUBJECT,
  };

  type Sent = { endpoint: string; payload: PushNotificationPayload };
  let sent: Sent[];
  let gone: Set<string>;
  const fakeSender: PushSender = {
    async send(target, payload) {
      if (gone.has(target.endpoint)) return "gone";
      sent.push({ endpoint: target.endpoint, payload: JSON.parse(payload) as PushNotificationPayload });
      return "sent";
    },
  };

  async function createUser(name: string) {
    userCount += 1;
    const email = `push-${name}-${userCount}-${run}@test.local`;
    await seedUsers(db, [{ email, role: "student", password: seedPassword, fullName: `${name} ${run}` }]);
    const [row] = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
    return row!;
  }
  const auth = (user: { id: string }) => ({ authorization: `Bearer ${app.jwt.sign({ sub: user.id })}` });
  const endpoint = () => `https://fcm.googleapis.com/fcm/send/${randomUUID()}`;
  async function subscribe(user: { id: string }, url = endpoint()) {
    const res = await app.inject({
      method: "POST",
      url: "/me/push-subscriptions",
      headers: auth(user),
      payload: { endpoint: url, keys: { p256dh: "BPub", auth: "secret" } },
    });
    return { res, url };
  }
  async function pair() {
    const alice = await createUser("alice");
    const bob = await createUser("bob");
    const conv = await app.inject({ method: "POST", url: "/conversations", headers: auth(alice), payload: { recipientId: bob.id } });
    const conversationId = (JSON.parse(conv.payload) as { item: { id: string } }).item.id;
    await openConversation(db, conversationId);
    return { alice, bob, conversationId };
  }

  beforeAll(async () => {
    process.env.VAPID_PUBLIC_KEY = "BTestPublicKey";
    process.env.VAPID_PRIVATE_KEY = "test-private-key";
    process.env.VAPID_SUBJECT = "mailto:test@example.org";
    pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
    db = drizzle(pool);
    await ensureMigrated(process.env.DATABASE_URL!);
    app = await buildApp({ pool, evaluateModeration: async () => true });
  });

  beforeEach(() => {
    sent = [];
    gone = new Set();
    setPushSenderForTests(fakeSender);
    resetChatBroadcastHub();
  });

  afterEach(() => {
    setPushSenderForTests(undefined);
  });

  afterAll(async () => {
    resetChatBroadcastHub();
    await app.close();
    await pool.end();
    for (const [key, value] of [
      ["VAPID_PUBLIC_KEY", previous.pub],
      ["VAPID_PRIVATE_KEY", previous.priv],
      ["VAPID_SUBJECT", previous.subject],
    ] as const) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  it("publishes the public key and stores one subscription per browser", async () => {
    const config = JSON.parse((await app.inject({ method: "GET", url: "/push/config" })).payload) as PushConfigResponse;
    expect(config).toEqual({ enabled: true, publicKey: "BTestPublicKey" });

    const alice = await createUser("alice");
    const bob = await createUser("bob");
    const { res, url } = await subscribe(alice);
    expect(res.statusCode).toBe(201);
    // Same browser, another account: the subscription moves.
    expect((await subscribe(bob, url)).res.statusCode).toBe(201);
    const rows = await db.select().from(pushSubscriptions).where(eq(pushSubscriptions.endpoint, url));
    expect(rows).toHaveLength(1);
    expect(rows[0]!.userId).toBe(bob.id);

    // Exactly what Chrome's `PushSubscription.toJSON()` sends.
    const fromBrowser = await app.inject({
      method: "POST",
      url: "/me/push-subscriptions",
      headers: auth(alice),
      payload: { endpoint: endpoint(), expirationTime: null, keys: { p256dh: "BPub", auth: "secret" } },
    });
    expect(fromBrowser.statusCode).toBe(201);

    const ssrf = await app.inject({
      method: "POST",
      url: "/me/push-subscriptions",
      headers: auth(bob),
      payload: { endpoint: "https://169.254.169.254/latest", keys: { p256dh: "x", auth: "y" } },
    });
    expect(JSON.parse(ssrf.payload)).toEqual({ error: "push_endpoint_not_allowed" });

    // Only the owner removes it.
    await app.inject({ method: "DELETE", url: "/me/push-subscriptions", headers: auth(alice), payload: { endpoint: url } });
    expect(await db.select().from(pushSubscriptions).where(eq(pushSubscriptions.endpoint, url))).toHaveLength(1);
    const removed = await app.inject({ method: "DELETE", url: "/me/push-subscriptions", headers: auth(bob), payload: { endpoint: url } });
    expect(removed.statusCode).toBe(204);
    expect(await db.select().from(pushSubscriptions).where(eq(pushSubscriptions.endpoint, url))).toHaveLength(0);
  });

  it("pushes a new message to the other participant, without its text", async () => {
    const { alice, bob, conversationId } = await pair();
    const { url } = await subscribe(bob);
    await subscribe(alice);
    await app.inject({
      method: "POST",
      url: `/conversations/${conversationId}/messages`,
      headers: auth(alice),
      payload: { body: "Le code secret est 1234" },
    });
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toEqual({
      endpoint: url,
      payload: {
        type: "chat",
        conversationId,
        senderName: `alice ${run}`,
        activity: "message",
        messageKind: "text",
        url: `/messages/${conversationId}`,
      },
    });
    expect(JSON.stringify(sent[0])).not.toContain("1234");
    const [row] = await db.select().from(pushSubscriptions).where(eq(pushSubscriptions.endpoint, url));
    expect(row!.lastUsedAt).toBeInstanceOf(Date);
  });

  it("skips people in the thread, throttles, respects blocks and drops gone browsers", async () => {
    const { alice, bob, conversationId } = await pair();
    const { url } = await subscribe(bob);
    const input = { conversationId, senderId: alice.id, senderName: "Alice", activity: "message" as const, messageKind: "text" as const };

    subscribeToConversation(conversationId, { readyState: 1, send: () => {} } as never, bob.id);
    expect(await notifyChatActivity(db as never, input)).toBe("watching");
    resetChatBroadcastHub();

    const t0 = 1_000_000;
    expect(await notifyChatActivity(db as never, input, t0)).toBe("sent");
    expect(await notifyChatActivity(db as never, input, t0 + PUSH_INTERVAL_MS - 1)).toBe("throttled");
    expect(await notifyChatActivity(db as never, input, t0 + PUSH_INTERVAL_MS)).toBe("sent");

    await app.inject({ method: "POST", url: `/users/${alice.id}/block`, headers: auth(bob) });
    expect(await notifyChatActivity(db as never, input, t0 + 10 * PUSH_INTERVAL_MS)).toBe("blocked");
    await app.inject({ method: "DELETE", url: `/users/${alice.id}/block`, headers: auth(bob) });

    gone.add(url);
    expect(await notifyChatActivity(db as never, input, t0 + 20 * PUSH_INTERVAL_MS)).toBe("sent");
    expect(await db.select().from(pushSubscriptions).where(eq(pushSubscriptions.endpoint, url))).toHaveLength(0);
    expect(await notifyChatActivity(db as never, input, t0 + 30 * PUSH_INTERVAL_MS)).toBe("no_subscription");

    setPushSenderForTests(null);
    expect(await notifyChatActivity(db as never, input)).toBe("off");

    // A broken sender never reaches the route that sent the message.
    await subscribe(bob);
    setPushSenderForTests({
      send: async () => {
        throw new Error("boom");
      },
    });
    expect(await notifyChatActivity(db as never, input, t0 + 40 * PUSH_INTERVAL_MS)).toBe("error");
  });

  it("pushes annotations and replies on a video", async () => {
    const { alice, bob, conversationId } = await pair();
    await subscribe(alice);
    await subscribe(bob);
    const video = await insertMessage(db as never, conversationId, alice.id, {
      kind: "video",
      attachment: { key: `${conversationId}/${randomUUID()}.webm`, mimeType: "video/webm", sizeBytes: 3, durationMs: 4000, source: "screen" },
    });
    const annotation = JSON.parse(
      (await app.inject({
        method: "POST",
        url: `/conversations/${conversationId}/messages/${video.id}/annotations`,
        headers: auth(bob),
        payload: { atMs: 1000, body: "Ici ?" },
      })).payload,
    ) as { item: { id: string } };
    await vi.waitFor(() => expect(sent.map((s) => s.payload.activity)).toEqual(["annotation"]));
    expect(sent[0]!.payload).toMatchObject({ senderName: `bob ${run}`, messageKind: "video" });

    await app.inject({
      method: "POST",
      url: `/annotations/${annotation.item.id}/replies`,
      headers: auth(alice),
      payload: { body: "Oui" },
    });
    await vi.waitFor(() => expect(sent.map((s) => s.payload.activity)).toEqual(["annotation", "reply"]));
  });

  it("says push is off without VAPID keys", async () => {
    const saved = process.env.VAPID_PRIVATE_KEY;
    delete process.env.VAPID_PRIVATE_KEY;
    try {
      const config = JSON.parse((await app.inject({ method: "GET", url: "/push/config" })).payload) as PushConfigResponse;
      expect(config).toEqual({ enabled: false });
      const alice = await createUser("alice");
      expect((await subscribe(alice)).res.statusCode).toBe(503);
    } finally {
      process.env.VAPID_PRIVATE_KEY = saved;
    }
  });
});
