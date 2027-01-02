import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import pg from "pg";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type {
  AdminChatReportsResponse,
  ChatSocketEvent,
  ConversationsListResponse,
  CreateChatReportResponse,
  MessagesListResponse,
  UpdateAdminChatReportResponse,
} from "@allaboard/types";

import { buildApp } from "../app";
import { seedUsers } from "../db/seed";
import { messages, users } from "../db/schema";
import { getMediaStorage, resetMediaStorageForTests } from "../lib/media-storage/index.js";
import {
  resetChatBroadcastHub,
  subscribeToConversation,
} from "../services/chat-broadcast";
import { loadOpenReportMediaKeys } from "../services/chat-safety";
import { insertMessage } from "../services/conversations";
import { ensureMigrated } from "../test/ensure-migrated.js";
import { openConversation } from "../test/open-conversation.js";

const seedPassword =
  process.env.DEV_SEED_PASSWORD?.trim() ||
  process.env.MVP_LOGIN_PASSWORD?.trim() ||
  "";

describe.skipIf(!process.env.DATABASE_URL || !seedPassword)(
  "chat reports and blocks (database)",
  () => {
    let pool: pg.Pool;
    let db: ReturnType<typeof drizzle>;
    let app: Awaited<ReturnType<typeof buildApp>>;
    let mediaDir: string;
    const previousEnv = {
      storage: process.env.MESSAGE_MEDIA_STORAGE,
      dir: process.env.MESSAGE_MEDIA_STORAGE_DIR,
    };
    const run = randomUUID().slice(0, 8);
    let userCount = 0;

    async function createUser(name: string, role: "student" | "admin" = "student") {
      userCount += 1;
      const email = `safety-${name}-${userCount}-${run}@test.local`;
      await seedUsers(db, [{ email, role, password: seedPassword, fullName: `${name} ${run}` }]);
      const [row] = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.email, email))
        .limit(1);
      return { id: row!.id, role };
    }

    async function call(
      user: { id: string; role?: string },
      method: "GET" | "POST" | "PATCH" | "DELETE",
      url: string,
      payload?: Record<string, unknown>,
    ) {
      return app.inject({
        method,
        url,
        headers: {
          authorization: `Bearer ${app.jwt.sign({ sub: user.id, role: user.role ?? "student" })}`,
        },
        ...(payload ? { payload } : {}),
      });
    }

    async function setup() {
      const reporter = await createUser("reporter");
      const reported = await createUser("reported");
      const conv = await call(reporter, "POST", "/conversations", { recipientId: reported.id });
      expect(conv.statusCode).toBe(201);
      const conversationId = (JSON.parse(conv.payload) as { item: { id: string } }).item.id;
      await openConversation(db, conversationId);
      return { reporter, reported, conversationId };
    }

    async function videoFrom(conversationId: string, authorId: string) {
      const messageId = randomUUID();
      const key = await getMediaStorage().save({
        conversationId,
        messageId,
        buffer: Buffer.from("webm-bytes"),
        mimeType: "video/webm",
      });
      const video = await insertMessage(
        db as never,
        conversationId,
        authorId,
        {
          kind: "video",
          attachment: { key, mimeType: "video/webm", sizeBytes: 10, durationMs: 3_000, source: "camera" },
        },
        { messageId },
      );
      return { video, key, filePath: path.join(mediaDir, key) };
    }

    function watch(conversationId: string): ChatSocketEvent[] {
      const events: ChatSocketEvent[] = [];
      subscribeToConversation(conversationId, {
        readyState: 1,
        send: (payload: string) => events.push(JSON.parse(payload) as ChatSocketEvent),
      } as never);
      return events;
    }

    async function inboxItem(user: { id: string }, conversationId: string) {
      const res = await call(user, "GET", "/conversations");
      return (JSON.parse(res.payload) as ConversationsListResponse).items.find(
        (c) => c.id === conversationId,
      );
    }

    beforeAll(async () => {
      mediaDir = await fs.mkdtemp(path.join(os.tmpdir(), "allaboard-safety-media-"));
      process.env.MESSAGE_MEDIA_STORAGE = "local";
      process.env.MESSAGE_MEDIA_STORAGE_DIR = mediaDir;
      resetMediaStorageForTests();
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
      await fs.rm(mediaDir, { recursive: true, force: true });
      if (previousEnv.storage === undefined) delete process.env.MESSAGE_MEDIA_STORAGE;
      else process.env.MESSAGE_MEDIA_STORAGE = previousEnv.storage;
      if (previousEnv.dir === undefined) delete process.env.MESSAGE_MEDIA_STORAGE_DIR;
      else process.env.MESSAGE_MEDIA_STORAGE_DIR = previousEnv.dir;
      resetMediaStorageForTests();
    });

    it("reports a message and blocks: nobody sends until the blocker unblocks", async () => {
      const { reporter, reported, conversationId } = await setup();
      const rude = await insertMessage(db as never, conversationId, reported.id, {
        kind: "text",
        body: "Rude words",
      });
      const { video } = await videoFrom(conversationId, reported.id);

      const report = await call(reporter, "POST", `/conversations/${conversationId}/reports`, {
        messageId: rude.id,
        reason: "harassment",
        details: "  Third time today  ",
        block: true,
      });
      expect(report.statusCode).toBe(201);
      expect(JSON.parse(report.payload) as CreateChatReportResponse).toMatchObject({
        item: { status: "open" },
        blocked: true,
      });

      // Both sides are stopped, in messages, annotations and new conversations.
      for (const sender of [reported, reporter]) {
        const send = await call(sender, "POST", `/conversations/${conversationId}/messages`, {
          body: "hello?",
        });
        expect(send.statusCode).toBe(403);
        expect(JSON.parse(send.payload)).toEqual({ error: "blocked" });
      }
      const annotate = await call(
        reported,
        "POST",
        `/conversations/${conversationId}/messages/${video.id}/annotations`,
        { atMs: 100, body: "Look" },
      );
      expect(annotate.statusCode).toBe(403);

      expect(await inboxItem(reporter, conversationId)).toMatchObject({
        blockedByMe: true,
        canSend: false,
      });
      expect(await inboxItem(reported, conversationId)).toMatchObject({
        blockedByMe: false,
        canSend: false,
      });
      const page = await call(reported, "GET", `/conversations/${conversationId}/messages`);
      expect(JSON.parse(page.payload) as MessagesListResponse).toMatchObject({
        blockedByMe: false,
        canSend: false,
      });

      // The existing conversation still opens; a new one cannot start.
      expect(
        (await call(reported, "POST", "/conversations", { recipientId: reporter.id })).statusCode,
      ).toBe(200);
      const stranger = await createUser("stranger");
      expect((await call(stranger, "POST", `/users/${reporter.id}/block`)).statusCode).toBe(200);
      const fresh = await call(stranger, "POST", "/conversations", { recipientId: reporter.id });
      expect(fresh.statusCode).toBe(403);
      expect(JSON.parse(fresh.payload)).toEqual({ error: "blocked" });

      // Only the blocker can lift it.
      await call(reported, "DELETE", `/users/${reporter.id}/block`);
      expect((await inboxItem(reporter, conversationId))?.canSend).toBe(false);
      const unblock = await call(reporter, "DELETE", `/users/${reported.id}/block`);
      expect(JSON.parse(unblock.payload)).toEqual({ blocked: false });
      expect(
        (
          await call(reported, "POST", `/conversations/${conversationId}/messages`, {
            body: "sorry",
          })
        ).statusCode,
      ).toBe(201);
    });

    it("refuses reports on own, deleted or already reported messages, and outside the conversation", async () => {
      const { reporter, reported, conversationId } = await setup();
      const mine = await insertMessage(db as never, conversationId, reporter.id, {
        kind: "text",
        body: "Mine",
      });
      const theirs = await insertMessage(db as never, conversationId, reported.id, {
        kind: "text",
        body: "Spam link",
      });
      const url = `/conversations/${conversationId}/reports`;

      expect(
        JSON.parse((await call(reporter, "POST", url, { messageId: mine.id, reason: "spam" })).payload),
      ).toEqual({ error: "cannot_report_own_message" });
      expect((await call(reporter, "POST", url, { reason: "nope" })).statusCode).toBe(400);
      expect(
        (await call(reporter, "POST", url, { reason: "spam", details: "x".repeat(1001) })).statusCode,
      ).toBe(400);
      expect(
        (await call(reporter, "POST", url, { messageId: randomUUID(), reason: "spam" })).statusCode,
      ).toBe(404);

      expect((await call(reporter, "POST", url, { messageId: theirs.id, reason: "spam" })).statusCode).toBe(201);
      const twice = await call(reporter, "POST", url, { messageId: theirs.id, reason: "spam" });
      expect(twice.statusCode).toBe(409);
      expect(JSON.parse(twice.payload)).toEqual({ error: "already_reported" });

      // Reporting the person, without a message.
      expect((await call(reported, "POST", `/conversations/${conversationId}/reports`, { reason: "other" })).statusCode).toBe(201);

      const outsider = await createUser("outsider");
      expect((await call(outsider, "POST", url, { reason: "spam" })).statusCode).toBe(403);
      expect((await call(reporter, "POST", `/users/${reporter.id}/block`)).statusCode).toBe(400);
    });

    it("keeps reported media as evidence, then lets an admin resolve and delete the message", async () => {
      const { reporter, reported, conversationId } = await setup();
      const admin = await createUser("admin", "admin");
      const { video, key, filePath } = await videoFrom(conversationId, reported.id);
      const second = await videoFrom(conversationId, reported.id);

      const first = await call(reporter, "POST", `/conversations/${conversationId}/reports`, {
        messageId: video.id,
        reason: "inappropriate",
      });
      const firstId = (JSON.parse(first.payload) as CreateChatReportResponse).item.id;
      const other = await call(reporter, "POST", `/conversations/${conversationId}/reports`, {
        messageId: second.video.id,
        reason: "inappropriate",
      });
      const otherId = (JSON.parse(other.payload) as CreateChatReportResponse).item.id;

      // The author deletes the reported video: the file stays for the admin.
      const deleted = await call(
        reported,
        "DELETE",
        `/conversations/${conversationId}/messages/${video.id}`,
      );
      expect(deleted.statusCode).toBe(200);
      await expect(fs.stat(filePath)).resolves.toBeTruthy();
      expect((await loadOpenReportMediaKeys(db as never)).has(key)).toBe(true);

      expect((await call(reporter, "GET", "/admin/chat-reports")).statusCode).toBe(403);
      const list = await call(admin, "GET", "/admin/chat-reports?status=open");
      expect(list.statusCode).toBe(200);
      const listed = (JSON.parse(list.payload) as AdminChatReportsResponse).items.find(
        (r) => r.id === firstId,
      );
      expect(listed).toMatchObject({
        reason: "inappropriate",
        status: "open",
        reporter: { id: reporter.id },
        reportedUser: { id: reported.id },
        conversationId,
        message: { id: video.id, kind: "video", deletedSince: true, attachment: { mimeType: "video/webm" } },
      });
      expect((await call(admin, "GET", "/admin/chat-reports?status=bogus")).statusCode).toBe(400);

      // Dismissing closes the report: the cleanup job may now remove the file.
      const dismissed = await call(admin, "PATCH", `/admin/chat-reports/${firstId}`, {
        status: "dismissed",
      });
      expect((JSON.parse(dismissed.payload) as UpdateAdminChatReportResponse).item).toMatchObject({
        status: "dismissed",
        handledBy: { id: admin.id },
      });
      expect((await loadOpenReportMediaKeys(db as never)).has(key)).toBe(false);

      expect(
        (await call(admin, "PATCH", `/admin/chat-reports/${otherId}`, { status: "dismissed", deleteMessage: true }))
          .statusCode,
      ).toBe(400);

      // Resolving with deleteMessage clears the message for both and removes its file.
      const events = watch(conversationId);
      const resolved = await call(admin, "PATCH", `/admin/chat-reports/${otherId}`, {
        status: "resolved",
        deleteMessage: true,
      });
      expect(resolved.statusCode).toBe(200);
      expect((JSON.parse(resolved.payload) as UpdateAdminChatReportResponse).item).toMatchObject({
        status: "resolved",
        message: { id: second.video.id, deletedSince: true },
      });
      expect(events).toEqual([
        expect.objectContaining({ type: "message.deleted", messageId: second.video.id }),
      ]);
      const [row] = await db.select().from(messages).where(eq(messages.id, second.video.id));
      expect(row?.deletedAt).toBeInstanceOf(Date);
      await expect(fs.stat(second.filePath)).rejects.toMatchObject({ code: "ENOENT" });
      expect((await call(admin, "PATCH", `/admin/chat-reports/${randomUUID()}`, { status: "resolved" })).statusCode).toBe(404);
    });
  },
);
