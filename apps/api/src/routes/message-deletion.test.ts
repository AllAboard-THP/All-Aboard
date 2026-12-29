import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import pg from "pg";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type {
  ChatSocketEvent,
  ConversationsListResponse,
  DeleteMessageResponse,
  MessagesListResponse,
} from "@allaboard/types";

import { buildApp } from "../app";
import { seedUsers } from "../db/seed";
import { messageAnnotations, messages, users } from "../db/schema";
import { getMediaStorage, resetMediaStorageForTests } from "../lib/media-storage/index.js";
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

describe.skipIf(!process.env.DATABASE_URL || !seedPassword)(
  "message deletion (database)",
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

    async function createUser(name: string) {
      userCount += 1;
      const email = `del-${name}-${userCount}-${run}@test.local`;
      await seedUsers(db, [
        { email, role: "student", password: seedPassword, fullName: `${name} ${run}` },
      ]);
      const [row] = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.email, email))
        .limit(1);
      return row!;
    }

    async function call(
      user: { id: string },
      method: "GET" | "POST" | "DELETE",
      url: string,
      payload?: Record<string, unknown>,
    ) {
      return app.inject({
        method,
        url,
        headers: { authorization: `Bearer ${app.jwt.sign({ sub: user.id })}` },
        ...(payload ? { payload } : {}),
      });
    }

    async function setup() {
      const author = await createUser("author");
      const viewer = await createUser("viewer");
      const conv = await call(author, "POST", "/conversations", {
        recipientId: viewer.id,
      });
      expect(conv.statusCode).toBe(201);
      const conversationId = (JSON.parse(conv.payload) as { item: { id: string } })
        .item.id;
      await openConversation(db, conversationId);
      return { author, viewer, conversationId };
    }

    /** A video message whose file really exists in the local media dir. */
    async function videoMessage(conversationId: string, authorId: string) {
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
          body: "Look at this",
          attachment: {
            key,
            mimeType: "video/webm",
            sizeBytes: 10,
            durationMs: 4_000,
            source: "screen",
          },
        },
        { messageId },
      );
      return { video, filePath: path.join(mediaDir, key) };
    }

    function watch(conversationId: string): ChatSocketEvent[] {
      const events: ChatSocketEvent[] = [];
      subscribeToConversation(conversationId, {
        readyState: 1,
        send: (payload: string) => events.push(JSON.parse(payload) as ChatSocketEvent),
      } as never);
      return events;
    }

    beforeAll(async () => {
      mediaDir = await fs.mkdtemp(path.join(os.tmpdir(), "allaboard-del-media-"));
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

    it("clears a video message in place, removes its file and annotations, and tells both sides", async () => {
      const { author, viewer, conversationId } = await setup();
      const { video, filePath } = await videoMessage(conversationId, author.id);
      await expect(fs.stat(filePath)).resolves.toBeTruthy();

      const annotated = await call(
        viewer,
        "POST",
        `/conversations/${conversationId}/messages/${video.id}/annotations`,
        { atMs: 1_000, body: "What is this?" },
      );
      expect(annotated.statusCode).toBe(201);

      const events = watch(conversationId);
      const res = await call(
        author,
        "DELETE",
        `/conversations/${conversationId}/messages/${video.id}`,
      );
      expect(res.statusCode).toBe(200);
      const { item } = JSON.parse(res.payload) as DeleteMessageResponse;
      expect(item).toMatchObject({ id: video.id, kind: "video", userId: author.id });
      expect(item.deletedAt).toEqual(expect.any(String));
      expect(item.body).toBeUndefined();
      expect(item.attachment).toBeUndefined();

      expect(events).toEqual([
        {
          type: "message.deleted",
          conversationId,
          messageId: video.id,
          deletedAt: item.deletedAt,
        },
      ]);

      await expect(fs.stat(filePath)).rejects.toMatchObject({ code: "ENOENT" });
      const [row] = await db.select().from(messages).where(eq(messages.id, video.id));
      expect(row).toMatchObject({
        body: null,
        attachmentKey: null,
        attachmentMime: null,
        attachmentSizeBytes: null,
        attachmentDurationMs: null,
        attachmentSource: null,
      });
      const left = await db
        .select()
        .from(messageAnnotations)
        .where(eq(messageAnnotations.messageId, video.id));
      expect(left).toHaveLength(0);

      // The placeholder stays in the thread for the other participant.
      const page = await call(viewer, "GET", `/conversations/${conversationId}/messages`);
      const listed = (JSON.parse(page.payload) as MessagesListResponse).items.find(
        (m) => m.id === video.id,
      );
      expect(listed).toMatchObject({ id: video.id, deletedAt: item.deletedAt });
      expect(listed?.attachment).toBeUndefined();
      expect(listed?.annotationCount).toBeUndefined();

      // No more annotations on it, and a second delete is refused.
      const annotate = await call(
        viewer,
        "POST",
        `/conversations/${conversationId}/messages/${video.id}/annotations`,
        { atMs: 500, body: "Still there?" },
      );
      expect(annotate.statusCode).toBe(409);
      expect(JSON.parse(annotate.payload)).toEqual({ error: "message_deleted" });
      const again = await call(
        author,
        "DELETE",
        `/conversations/${conversationId}/messages/${video.id}`,
      );
      expect(again.statusCode).toBe(409);
    });

    it("lets only the author delete, inside the viewer's conversations", async () => {
      const { author, viewer, conversationId } = await setup();
      const text = await insertMessage(db as never, conversationId, author.id, {
        kind: "text",
        body: "Hello",
      });
      const url = `/conversations/${conversationId}/messages/${text.id}`;

      const byViewer = await call(viewer, "DELETE", url);
      expect(byViewer.statusCode).toBe(403);
      expect(JSON.parse(byViewer.payload)).toEqual({ error: "not_author" });

      const outsider = await createUser("outsider");
      expect((await call(outsider, "DELETE", url)).statusCode).toBe(403);

      expect(
        (await call(author, "DELETE", `/conversations/${conversationId}/messages/${randomUUID()}`))
          .statusCode,
      ).toBe(404);
      expect(
        (await call(author, "DELETE", `/conversations/${conversationId}/messages/not-a-uuid`))
          .statusCode,
      ).toBe(404);

      const ok = await call(author, "DELETE", url);
      expect(ok.statusCode).toBe(200);
      expect((JSON.parse(ok.payload) as DeleteMessageResponse).item.body).toBeUndefined();
    });

    it("drops deleted messages from the unread count and shows the placeholder as last message", async () => {
      const { author, viewer, conversationId } = await setup();
      await insertMessage(db as never, conversationId, author.id, { kind: "text", body: "One" });
      const second = await insertMessage(db as never, conversationId, author.id, {
        kind: "text",
        body: "Two",
      });

      const before = await call(viewer, "GET", "/conversations");
      const beforeItem = (JSON.parse(before.payload) as ConversationsListResponse).items.find(
        (c) => c.id === conversationId,
      );
      expect(beforeItem?.unreadCount).toBe(2);

      await call(author, "DELETE", `/conversations/${conversationId}/messages/${second.id}`);

      const after = await call(viewer, "GET", "/conversations");
      const afterItem = (JSON.parse(after.payload) as ConversationsListResponse).items.find(
        (c) => c.id === conversationId,
      );
      expect(afterItem?.unreadCount).toBe(1);
      expect(afterItem?.lastMessage).toMatchObject({ id: second.id });
      expect(afterItem?.lastMessage?.deletedAt).toEqual(expect.any(String));
      expect(afterItem?.lastMessage?.body).toBeUndefined();
    });
  },
);
