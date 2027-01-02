import { randomUUID } from "node:crypto";

import pg from "pg";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type {
  ConversationSearchResponse,
  CreateMessageResponse,
  MessagesListResponse,
} from "@allaboard/types";

import { buildApp } from "../app";
import { seedUsers } from "../db/seed";
import { users } from "../db/schema";
import { insertMessage, loadMessagesAround } from "../services/conversations";
import { ensureMigrated } from "../test/ensure-migrated.js";
import { openConversation } from "../test/open-conversation.js";

const seedPassword =
  process.env.DEV_SEED_PASSWORD?.trim() ||
  process.env.MVP_LOGIN_PASSWORD?.trim() ||
  "";

describe.skipIf(!process.env.DATABASE_URL || !seedPassword)(
  "chat search (database)",
  () => {
    let pool: pg.Pool;
    let db: ReturnType<typeof drizzle>;
    let app: Awaited<ReturnType<typeof buildApp>>;
    const run = randomUUID().slice(0, 8);
    // A word no other test writes, so hits come from this file only.
    const word = `zorglub${run}`;

    async function createUser(name: string) {
      const email = `search-${name}-${run}@test.local`;
      await seedUsers(db, [{ email, role: "student", password: seedPassword, fullName: `${name} ${run}` }]);
      const [row] = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
      return row!;
    }
    const auth = (user: { id: string }) => ({ authorization: `Bearer ${app.jwt.sign({ sub: user.id })}` });
    async function search(user: { id: string }, q: string, page = 1) {
      const res = await app.inject({
        method: "GET",
        url: `/conversations/search?q=${encodeURIComponent(q)}&page=${page}`,
        headers: auth(user),
      });
      return { status: res.statusCode, body: JSON.parse(res.payload) as ConversationSearchResponse };
    }

    let alice: { id: string };
    let bob: { id: string };
    let carol: { id: string };
    let withBob: string;
    let withCarol: string;

    beforeAll(async () => {
      pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
      db = drizzle(pool);
      await ensureMigrated(process.env.DATABASE_URL!);
      app = await buildApp({ pool, evaluateModeration: async () => true });
      alice = await createUser("alice");
      bob = await createUser("bob");
      carol = await createUser("carol");
      const open = async (other: { id: string }) =>
        (JSON.parse(
          (await app.inject({ method: "POST", url: "/conversations", headers: auth(alice), payload: { recipientId: other.id } })).payload,
        ) as { item: { id: string } }).item.id;
      withBob = await open(bob);
      withCarol = await open(carol);
      await openConversation(db, withBob);
      await openConversation(db, withCarol);
    });

    afterAll(async () => {
      await app.close();
      await pool.end();
    });

    it("finds messages, annotations and replies in my conversations only, accents folded", async () => {
      const send = async (from: { id: string }, conversationId: string, body: string) =>
        (JSON.parse(
          (await app.inject({ method: "POST", url: `/conversations/${conversationId}/messages`, headers: auth(from), payload: { body } })).payload,
        ) as CreateMessageResponse).item;
      const hit = await send(bob, withBob, `Le déploiement ${word} a échoué avec des erreurs`);
      await send(carol, withCarol, `Rien à voir avec ${word}`);
      const video = await insertMessage(db as never, withBob, bob.id, {
        kind: "video",
        attachment: { key: `${withBob}/${randomUUID()}.webm`, mimeType: "video/webm", sizeBytes: 3, durationMs: 5000, source: "screen" },
      });
      const annotation = JSON.parse(
        (await app.inject({
          method: "POST",
          url: `/conversations/${withBob}/messages/${video.id}/annotations`,
          headers: auth(alice),
          payload: { atMs: 1000, body: `Pourquoi ${word} ici ?` },
        })).payload,
      ) as { item: { id: string } };
      await app.inject({
        method: "POST",
        url: `/annotations/${annotation.item.id}/replies`,
        headers: auth(bob),
        payload: { body: `Parce que ${word} manquait` },
      });

      const forBob = await search(bob, `${word} deploiement`);
      expect(forBob.status).toBe(200);
      expect(forBob.body.items.map((i) => i.messageId)).toEqual([hit.id]);
      const first = forBob.body.items[0]!;
      expect(first).toMatchObject({
        conversationId: withBob,
        otherParticipant: { id: alice.id },
        source: "message",
        authorId: bob.id,
        messageKind: "text",
      });
      expect(first.highlights.map(([s, e]) => first.excerpt.slice(s, e))).toEqual(["déploiement", word]);

      const forAlice = await search(alice, word);
      expect(forAlice.body.items.map((i) => i.source).sort()).toEqual([
        "annotation",
        "annotation_reply",
        "message",
        "message",
      ]);
      expect(forAlice.body.items.find((i) => i.source === "annotation")).toMatchObject({
        messageId: video.id,
        annotationId: annotation.item.id,
        messageKind: "video",
      });

      // Carol sees only her own conversation.
      const forCarol = await search(carol, word);
      expect(forCarol.body.items).toHaveLength(1);
      expect(forCarol.body.items[0]!.conversationId).toBe(withCarol);

      // Plural and accents: "erreur" finds "erreurs", "echoue" finds "échoué".
      expect((await search(bob, `${word} erreur echoue`)).body.items).toHaveLength(1);

      // Deleted messages drop out.
      await app.inject({ method: "DELETE", url: `/conversations/${withBob}/messages/${hit.id}`, headers: auth(bob) });
      expect((await search(bob, `${word} deploiement`)).body.items).toHaveLength(0);
    });

    it("validates the query and pages results", async () => {
      expect((await search(alice, "a")).status).toBe(400);
      for (let i = 0; i < 22; i += 1) {
        await insertMessage(db as never, withCarol, carol.id, { kind: "text", body: `page${run} numéro ${i}` });
      }
      const first = await search(alice, `page${run}`);
      expect(first.body.items).toHaveLength(20);
      expect(first.body.pagination).toEqual({ page: 1, limit: 20, hasMore: true });
      const second = await search(alice, `page${run}`, 2);
      expect(second.body.items).toHaveLength(2);
      expect(second.body.pagination.hasMore).toBe(false);
    });

    it("opens a thread around a message, down to it and a few older ones", async () => {
      const bodies: string[] = [];
      const ids: string[] = [];
      for (let i = 0; i < 30; i += 1) {
        const m = await insertMessage(db as never, withBob, bob.id, { kind: "text", body: `fil ${i}` });
        ids.push(m.id);
        bodies.push(m.body!);
      }
      const target = ids[5]!;
      const res = await app.inject({
        method: "GET",
        url: `/conversations/${withBob}/messages?around=${target}`,
        headers: auth(alice),
      });
      const page = JSON.parse(res.payload) as MessagesListResponse;
      expect(page.items.at(-1)?.body).toBe("fil 29");
      expect(page.items.some((m) => m.id === target)).toBe(true);
      expect(page.items.map((m) => m.body)).toContain("fil 0");
      expect(page.pagination.limit).toBe(page.items.length);

      const elsewhere = await app.inject({
        method: "GET",
        url: `/conversations/${withCarol}/messages?around=${target}`,
        headers: auth(alice),
      });
      expect(elsewhere.statusCode).toBe(404);
    });

    it("finds words written with œ or æ when typed without (#241)", async () => {
      await insertMessage(db as never, withBob, bob.id, { kind: "text", body: `Mon cœur de métier ${word}x` });
      const hits = (await search(alice, `coeur ${word}x`)).body.items;
      expect(hits).toHaveLength(1);
      expect(hits[0]!.highlights.map(([s, e]) => hits[0]!.excerpt.slice(s, e))).toContain("cœur");
    });

    it("loads older pages with a cursor and says when there are more", async () => {
      const conv = JSON.parse(
        (await app.inject({ method: "POST", url: "/conversations", headers: auth(bob), payload: { recipientId: carol.id } })).payload,
      ) as { item: { id: string } };
      const base = `/conversations/${conv.item.id}/messages`;
      for (let i = 0; i < 25; i += 1) {
        await insertMessage(db as never, conv.item.id, bob.id, { kind: "text", body: `ancien ${i}` });
      }
      const get = async (query: string) =>
        JSON.parse((await app.inject({ method: "GET", url: `${base}?${query}`, headers: auth(carol) })).payload) as MessagesListResponse;

      const latest = await get("limit=10");
      expect(latest.items.map((m) => m.body)).toEqual(Array.from({ length: 10 }, (_, i) => `ancien ${15 + i}`));
      expect(latest.hasOlder).toBe(true);

      const older = await get(`before=${latest.items[0]!.id}&limit=10`);
      expect(older.items.map((m) => m.body)).toEqual(Array.from({ length: 10 }, (_, i) => `ancien ${5 + i}`));
      expect(older.hasOlder).toBe(true);

      const oldest = await get(`before=${older.items[0]!.id}&limit=10`);
      expect(oldest.items.map((m) => m.body)).toEqual(Array.from({ length: 5 }, (_, i) => `ancien ${i}`));
      expect(oldest.hasOlder).toBe(false);

      const unknown = await app.inject({ method: "GET", url: `${base}?before=${randomUUID()}`, headers: auth(carol) });
      expect(unknown.statusCode).toBe(404);
    });

    it("stops an around window before the newest messages when there are too many", async () => {
      const dave = await createUser("dave");
      const conv = JSON.parse(
        (await app.inject({ method: "POST", url: "/conversations", headers: auth(carol), payload: { recipientId: dave.id } })).payload,
      ) as { item: { id: string } };
      const ids: string[] = [];
      for (let i = 0; i < 20; i += 1) {
        ids.push((await insertMessage(db as never, conv.item.id, carol.id, { kind: "text", body: `fenêtre ${i}` })).id);
      }
      const window = await loadMessagesAround(db as never, conv.item.id, ids[8]!, dave.id, 5);
      expect(window!.items.map((m) => m.body)).toEqual(
        Array.from({ length: 14 }, (_, i) => `fenêtre ${i}`),
      );
      expect(window!.hasNewer).toBe(true);
      expect(window!.hasOlder).toBe(false);

      const full = await loadMessagesAround(db as never, conv.item.id, ids[15]!, dave.id);
      expect(full!.hasNewer).toBe(false);
      expect(full!.hasOlder).toBe(true);
      expect(full!.items.at(-1)?.body).toBe("fenêtre 19");
    });
  },
);
