import { randomUUID } from "node:crypto";

import pg from "pg";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type {
  ChatMessage,
  ChatSocketEvent,
  CreateMessageResponse,
  MessageReactionsResponse,
  MessagesListResponse,
  UpdateMessageResponse,
} from "@allaboard/types";

import { buildApp } from "../app";
import { seedUsers } from "../db/seed";
import { users } from "../db/schema";
import {
  resetChatBroadcastHub,
  subscribeToConversation,
} from "../services/chat-broadcast";
import { insertMessage } from "../services/conversations";
import { ensureMigrated } from "../test/ensure-migrated.js";
import { openConversation } from "../test/open-conversation.js";

const seedPassword =
  process.env.DEV_SEED_PASSWORD?.trim() ||
  process.env.MVP_LOGIN_PASSWORD?.trim() ||
  "";

const HEART = "\u2764\uFE0F";

describe.skipIf(!process.env.DATABASE_URL || !seedPassword)(
  "chat lot 2: edit, reply, reactions, seen, typing (database)",
  () => {
    let pool: pg.Pool;
    let db: ReturnType<typeof drizzle>;
    let app: Awaited<ReturnType<typeof buildApp>>;
    const run = randomUUID().slice(0, 8);
    let userCount = 0;

    async function createUser(name: string) {
      userCount += 1;
      const email = `lot2-${name}-${userCount}-${run}@test.local`;
      await seedUsers(db, [{ email, role: "student", password: seedPassword, fullName: `${name} ${run}` }]);
      const [row] = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
      return row!;
    }

    function token(user: { id: string }) {
      return app.jwt.sign({ sub: user.id });
    }

    async function call(
      user: { id: string },
      method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE",
      url: string,
      payload?: Record<string, unknown>,
    ) {
      return app.inject({
        method,
        url,
        headers: { authorization: `Bearer ${token(user)}` },
        ...(payload ? { payload } : {}),
      });
    }

    async function setup() {
      const alice = await createUser("alice");
      const bob = await createUser("bob");
      const conv = await call(alice, "POST", "/conversations", { recipientId: bob.id });
      const conversationId = (JSON.parse(conv.payload) as { item: { id: string } }).item.id;
      await openConversation(db, conversationId);
      return { alice, bob, conversationId, base: `/conversations/${conversationId}/messages` };
    }

    function watch(conversationId: string): ChatSocketEvent[] {
      const events: ChatSocketEvent[] = [];
      subscribeToConversation(conversationId, {
        readyState: 1,
        send: (payload: string) => events.push(JSON.parse(payload) as ChatSocketEvent),
      } as never);
      return events;
    }

    async function page(user: { id: string }, base: string) {
      const res = await call(user, "GET", base);
      return JSON.parse(res.payload) as MessagesListResponse;
    }

    beforeAll(async () => {
      pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
      db = drizzle(pool);
      await ensureMigrated(process.env.DATABASE_URL!);
      app = await buildApp({ pool, evaluateModeration: async () => true });
    });

    beforeEach(() => {
      resetChatBroadcastHub();
    });

    afterAll(async () => {
      resetChatBroadcastHub();
      await app.close();
      await pool.end();
    });

    it("lets the author edit a text message, and only that", async () => {
      const { alice, bob, conversationId, base } = await setup();
      const sent = await call(alice, "POST", base, { body: "Rendez-vous à 14h" });
      const message = (JSON.parse(sent.payload) as CreateMessageResponse).item;
      expect(message.editedAt).toBeUndefined();
      expect(message.reactions).toEqual([]);

      const events = watch(conversationId);
      const edited = await call(alice, "PATCH", `${base}/${message.id}`, { body: "  Rendez-vous à 15h  " });
      expect(edited.statusCode).toBe(200);
      const item = (JSON.parse(edited.payload) as UpdateMessageResponse).item;
      expect(item).toMatchObject({ id: message.id, body: "Rendez-vous à 15h" });
      expect(item.editedAt).toEqual(expect.any(String));
      expect(events).toEqual([
        {
          type: "message.updated",
          conversationId,
          item: expect.objectContaining({ id: message.id, body: "Rendez-vous à 15h", editedAt: item.editedAt }),
        },
      ]);
      expect((events[0] as { item: ChatMessage }).item.reactions).toBeUndefined();
      expect((await page(bob, base)).items.find((m) => m.id === message.id)?.editedAt).toBe(item.editedAt);

      expect((await call(bob, "PATCH", `${base}/${message.id}`, { body: "Non" })).statusCode).toBe(403);
      expect((await call(alice, "PATCH", `${base}/${message.id}`, { body: "   " })).statusCode).toBe(400);
      expect((await call(alice, "PATCH", `${base}/${message.id}`, { body: "x", extra: 1 })).statusCode).toBe(400);

      const voice = await insertMessage(db as never, conversationId, alice.id, {
        kind: "audio",
        attachment: { key: `${conversationId}/${randomUUID()}.webm`, mimeType: "audio/webm", sizeBytes: 3, durationMs: 1000, source: "microphone" },
      });
      const notText = await call(alice, "PATCH", `${base}/${voice.id}`, { body: "Légende" });
      expect(JSON.parse(notText.payload)).toEqual({ error: "not_a_text_message" });

      await call(alice, "DELETE", `${base}/${message.id}`);
      expect((await call(alice, "PATCH", `${base}/${message.id}`, { body: "Trop tard" })).statusCode).toBe(409);
    });

    it("replies to a message with an excerpt that follows its deletion", async () => {
      const { alice, bob, base } = await setup();
      const long = "Peux-tu relire mon code ? ".repeat(10);
      const original = (JSON.parse((await call(alice, "POST", base, { body: long })).payload) as CreateMessageResponse).item;

      const replied = await call(bob, "POST", base, { body: "Oui, ce soir", replyToMessageId: original.id });
      expect(replied.statusCode).toBe(201);
      const reply = (JSON.parse(replied.payload) as CreateMessageResponse).item;
      expect(reply.replyTo).toMatchObject({
        id: original.id,
        userId: alice.id,
        kind: "text",
        deleted: false,
      });
      expect(reply.replyTo!.excerpt!.length).toBe(141);
      expect(reply.replyTo!.excerpt!.endsWith("…")).toBe(true);

      // Not in this conversation, or not a uuid.
      const elsewhere = await setup();
      const foreign = (JSON.parse((await call(elsewhere.alice, "POST", elsewhere.base, { body: "Ailleurs" })).payload) as CreateMessageResponse).item;
      const bad = await call(bob, "POST", base, { body: "?", replyToMessageId: foreign.id });
      expect(bad.statusCode).toBe(400);
      expect(JSON.parse(bad.payload)).toEqual({ error: "invalid_reply_to" });
      expect((await call(bob, "POST", base, { body: "?", replyToMessageId: "nope" })).statusCode).toBe(400);

      await call(alice, "DELETE", `${base}/${original.id}`);
      const listed = (await page(bob, base)).items.find((m) => m.id === reply.id);
      expect(listed?.replyTo).toEqual({
        id: original.id,
        userId: alice.id,
        userName: expect.any(String),
        kind: "text",
        deleted: true,
      });
      const toDeleted = await call(bob, "POST", base, { body: "?", replyToMessageId: original.id });
      expect(toDeleted.statusCode).toBe(409);
    });

    it("counts reactions per emoji with the viewer's own, and pushes the counts", async () => {
      const { alice, bob, conversationId, base } = await setup();
      const message = (JSON.parse((await call(alice, "POST", base, { body: "Merci pour l'aide" })).payload) as CreateMessageResponse).item;
      const url = (emoji: string) => `${base}/${message.id}/reactions/${encodeURIComponent(emoji)}`;
      const events = watch(conversationId);

      const first = await call(bob, "PUT", url(HEART));
      expect(first.statusCode).toBe(200);
      expect((JSON.parse(first.payload) as MessageReactionsResponse).reactions).toEqual([
        { emoji: HEART, count: 1, mine: true },
      ]);
      await call(bob, "PUT", url("👍"));
      const fromAlice = await call(alice, "PUT", url("👍"));
      // Picker order: 👍 before ❤️.
      expect((JSON.parse(fromAlice.payload) as MessageReactionsResponse).reactions).toEqual([
        { emoji: "👍", count: 2, mine: true },
        { emoji: HEART, count: 1, mine: false },
      ]);

      // Idempotent: a second PUT changes nothing and pushes nothing.
      const before = events.length;
      await call(alice, "PUT", url("👍"));
      expect(events.length).toBe(before);
      expect(events.at(-1)).toEqual({
        type: "message.reactions",
        conversationId,
        messageId: message.id,
        userId: alice.id,
        emoji: "👍",
        added: true,
        counts: [
          { emoji: "👍", count: 2 },
          { emoji: HEART, count: 1 },
        ],
      });

      const removed = await call(bob, "DELETE", url(HEART));
      expect((JSON.parse(removed.payload) as MessageReactionsResponse).reactions).toEqual([
        { emoji: "👍", count: 2, mine: true },
      ]);
      expect((await page(alice, base)).items.find((m) => m.id === message.id)?.reactions).toEqual([
        { emoji: "👍", count: 2, mine: true },
      ]);

      expect((await call(bob, "PUT", url("🎉"))).statusCode).toBe(400);
      expect((await call(bob, "PUT", url("\u2764"))).statusCode).toBe(400);
      const outsider = await createUser("outsider");
      expect((await call(outsider, "PUT", url("👍"))).statusCode).toBe(403);

      await call(alice, "POST", `/users/${bob.id}/block`);
      expect((await call(bob, "PUT", url("✅"))).statusCode).toBe(403);
      await call(alice, "DELETE", `/users/${bob.id}/block`);

      await call(alice, "DELETE", `${base}/${message.id}`);
      expect((await call(bob, "PUT", url("✅"))).statusCode).toBe(409);
    });

    it("pushes read markers and exposes the other participant's", async () => {
      const { alice, bob, conversationId, base } = await setup();
      await call(alice, "POST", base, { body: "Tu as vu ?" });
      const events = watch(conversationId);

      const read = await call(bob, "PATCH", `/conversations/${conversationId}/read`);
      const { lastReadAt } = JSON.parse(read.payload) as { lastReadAt: string };
      expect(events).toEqual([
        { type: "conversation.read", conversationId, userId: bob.id, lastReadAt },
      ]);
      expect((await page(alice, base)).peerLastReadAt).toBe(lastReadAt);

      // Sending also marks the sender as having read everything before.
      await call(bob, "POST", base, { body: "Oui" });
      expect(events.at(-1)).toMatchObject({ type: "conversation.read", userId: bob.id });
    });

    it("relays typing to the other participant only, throttled", async () => {
      const { alice, bob, conversationId } = await setup();
      const url = (user: { id: string }) =>
        `/conversations/${conversationId}/ws?token=${encodeURIComponent(token(user))}`;
      const received: { alice: unknown[]; bob: unknown[] } = { alice: [], bob: [] };
      const aliceWs = await app.injectWS(url(alice));
      const bobWs = await app.injectWS(url(bob));
      aliceWs.on("message", (data) => received.alice.push(JSON.parse(String(data))));
      bobWs.on("message", (data) => received.bob.push(JSON.parse(String(data))));
      // Subscriptions are set up after async checks.
      await new Promise((resolve) => setTimeout(resolve, 300));

      aliceWs.send(JSON.stringify({ type: "typing" }));
      aliceWs.send(JSON.stringify({ type: "typing" }));
      aliceWs.send("not json");
      aliceWs.send(JSON.stringify({ type: "message", body: "ignored" }));
      await new Promise((resolve) => setTimeout(resolve, 300));

      expect(received.bob).toEqual([
        { type: "conversation.typing", conversationId, userId: alice.id },
      ]);
      expect(received.alice).toEqual([]);
      aliceWs.terminate();
      bobWs.terminate();
    });

    it("tells open inboxes when a conversation changes", async () => {
      const { alice, bob, conversationId, base } = await setup();
      const outsider = await createUser("outsider");
      const open = async (user: { id: string }) => {
        const res = await call(user as never, "GET", "/me/ws-token");
        const { token: wsToken } = JSON.parse(res.payload) as { token: string };
        const ws = await app.injectWS(`/me/ws?token=${encodeURIComponent(wsToken)}`);
        const events: unknown[] = [];
        ws.on("message", (data) => events.push(JSON.parse(String(data))));
        return { ws, events };
      };
      const settle = () => new Promise((resolve) => setTimeout(resolve, 300));
      const a = await open(alice);
      const b = await open(bob);
      const o = await open(outsider);
      await settle();
      const changed = { type: "inbox.changed", conversationId };

      const sent = await call(alice, "POST", base, { body: "Coucou" });
      const { item } = JSON.parse(sent.payload) as { item: { id: string } };
      await settle();
      expect(a.events).toEqual([changed]);
      expect(b.events).toEqual([changed]);

      // Reading only moves the reader's own unread count.
      await call(bob, "PATCH", `/conversations/${conversationId}/read`);
      await settle();
      expect(a.events).toHaveLength(1);
      expect(b.events).toHaveLength(2);

      await call(alice, "PATCH", `${base}/${item.id}`, { body: "Coucou !" });
      await call(alice, "DELETE", `${base}/${item.id}`);
      await settle();
      expect(b.events).toHaveLength(4);
      expect(o.events).toEqual([]);

      const refused = await app.injectWS("/me/ws?token=nope");
      const code = await new Promise((resolve) => refused.on("close", resolve));
      expect(code).toBe(4401);
      for (const { ws } of [a, b, o]) ws.terminate();
    });
  },
);
