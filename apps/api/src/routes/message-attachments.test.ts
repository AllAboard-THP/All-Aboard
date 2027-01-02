import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import pg from "pg";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type {
  CreateMessageResponse,
  MessagesListResponse,
} from "@allaboard/types";

import { buildApp } from "../app";
import { seedUsers } from "../db/seed";
import { users } from "../db/schema";
import { resetMediaStorageForTests } from "../lib/media-storage/index.js";
import { MESSAGE_ATTACHMENT_MAX_BYTES } from "../services/message-media-upload-rules.js";
import { ensureMigrated } from "../test/ensure-migrated.js";
import { openConversation } from "../test/open-conversation.js";

const seedPassword =
  process.env.DEV_SEED_PASSWORD?.trim() ||
  process.env.MVP_LOGIN_PASSWORD?.trim() ||
  "";

const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.alloc(32, 1),
]);
const PDF = Buffer.from("%PDF-1.7\n1 0 obj\n<<>>\nendobj\n%%EOF\n", "latin1");

function multipart(
  fields: Record<string, string>,
  file: { filename: string; contentType: string; buffer: Buffer },
) {
  const boundary = `----AllAboardLot3${Date.now()}`;
  const chunks: Buffer[] = [];
  for (const [key, value] of Object.entries(fields)) {
    chunks.push(
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${key}"\r\n\r\n${value}\r\n`),
    );
  }
  chunks.push(
    Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${file.filename}"\r\n` +
        `Content-Type: ${file.contentType}\r\n\r\n`,
    ),
    file.buffer,
    Buffer.from(`\r\n--${boundary}--\r\n`),
  );
  return {
    payload: Buffer.concat(chunks),
    contentType: `multipart/form-data; boundary=${boundary}`,
  };
}

describe.skipIf(!process.env.DATABASE_URL || !seedPassword)(
  "images and PDF in the chat (database)",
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

    async function createUser(name: string) {
      const email = `lot3-${name}-${run}@test.local`;
      await seedUsers(db, [{ email, role: "student", password: seedPassword, fullName: `${name} ${run}` }]);
      const [row] = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
      return row!;
    }

    let alice: { id: string };
    let bob: { id: string };
    let base: string;

    async function upload(
      fields: Record<string, string>,
      file: { filename: string; contentType: string; buffer: Buffer },
    ) {
      const body = multipart(fields, file);
      return app.inject({
        method: "POST",
        url: base,
        headers: {
          authorization: `Bearer ${app.jwt.sign({ sub: alice.id })}`,
          "content-type": body.contentType,
        },
        payload: body.payload,
      });
    }

    beforeAll(async () => {
      mediaDir = await fs.mkdtemp(path.join(os.tmpdir(), "allaboard-lot3-media-"));
      process.env.MESSAGE_MEDIA_STORAGE = "local";
      process.env.MESSAGE_MEDIA_STORAGE_DIR = mediaDir;
      resetMediaStorageForTests();
      pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
      db = drizzle(pool);
      await ensureMigrated(process.env.DATABASE_URL!);
      app = await buildApp({ pool, evaluateModeration: async () => true });
      alice = await createUser("alice");
      bob = await createUser("bob");
      const conv = await app.inject({
        method: "POST",
        url: "/conversations",
        headers: { authorization: `Bearer ${app.jwt.sign({ sub: alice.id })}` },
        payload: { recipientId: bob.id },
      });
      const conversationId = (JSON.parse(conv.payload) as { item: { id: string } }).item.id;
      await openConversation(db, conversationId);
      base = `/conversations/${conversationId}/messages`;
    });

    afterAll(async () => {
      await app.close();
      await pool.end();
      await fs.rm(mediaDir, { recursive: true, force: true });
      if (previousEnv.storage === undefined) delete process.env.MESSAGE_MEDIA_STORAGE;
      else process.env.MESSAGE_MEDIA_STORAGE = previousEnv.storage;
      if (previousEnv.dir === undefined) delete process.env.MESSAGE_MEDIA_STORAGE_DIR;
      else process.env.MESSAGE_MEDIA_STORAGE_DIR = previousEnv.dir;
      resetMediaStorageForTests();
    });

    it("sends an image with a caption and keeps its name", async () => {
      const res = await upload(
        { kind: "image", source: "upload", body: "Mon écran d'erreur" },
        { filename: "capture erreur.png", contentType: "image/png", buffer: PNG },
      );
      expect(res.statusCode).toBe(201);
      const item = (JSON.parse(res.payload) as CreateMessageResponse).item;
      expect(item).toMatchObject({
        kind: "image",
        body: "Mon écran d'erreur",
        attachment: {
          mimeType: "image/png",
          sizeBytes: PNG.length,
          source: "upload",
          name: "capture erreur.png",
        },
      });
      expect(item.attachment?.durationMs).toBeUndefined();
      expect(item.attachment?.url).toMatch(/\.png$/);

      const page = await app.inject({
        method: "GET",
        url: base,
        headers: { authorization: `Bearer ${app.jwt.sign({ sub: bob.id })}` },
      });
      const listed = (JSON.parse(page.payload) as MessagesListResponse).items.find((m) => m.id === item.id);
      expect(listed?.attachment?.name).toBe("capture erreur.png");
    });

    it("sends a PDF that the local media route serves as a download", async () => {
      const res = await upload(
        { kind: "file", source: "upload" },
        { filename: "../../Relevé mai.pdf", contentType: "application/pdf", buffer: PDF },
      );
      expect(res.statusCode).toBe(201);
      const item = (JSON.parse(res.payload) as CreateMessageResponse).item;
      expect(item).toMatchObject({ kind: "file", attachment: { name: "Relevé mai.pdf" } });

      const file = await app.inject({ method: "GET", url: new URL(item.attachment!.url).pathname });
      expect(file.statusCode).toBe(200);
      expect(file.headers["content-disposition"]).toBe("attachment");
      expect(file.headers["x-content-type-options"]).toBe("nosniff");
      expect(file.headers["content-type"]).toContain("application/pdf");
    });

    it("refuses lying bytes, wrong sources and files over 10 MB", async () => {
      const lying = await upload(
        { kind: "file", source: "upload" },
        { filename: "x.pdf", contentType: "application/pdf", buffer: PNG },
      );
      expect(JSON.parse(lying.payload)).toEqual({ error: "invalid_file_type" });

      const svg = await upload(
        { kind: "image", source: "upload" },
        { filename: "x.svg", contentType: "image/svg+xml", buffer: Buffer.from("<svg/>") },
      );
      expect(JSON.parse(svg.payload)).toEqual({ error: "invalid_file_type" });

      const camera = await upload(
        { kind: "image", source: "camera" },
        { filename: "x.png", contentType: "image/png", buffer: PNG },
      );
      expect(JSON.parse(camera.payload)).toEqual({ error: "invalid_media_source" });

      const big = await upload(
        { kind: "image", source: "upload" },
        {
          filename: "big.png",
          contentType: "image/png",
          buffer: Buffer.concat([PNG, Buffer.alloc(MESSAGE_ATTACHMENT_MAX_BYTES)]),
        },
      );
      expect(JSON.parse(big.payload)).toEqual({ error: "file_too_large" });

      // Nothing was stored for the refused uploads.
      const stored = await fs.readdir(path.join(mediaDir, base.split("/")[2]!));
      expect(stored.every((name) => /\.(png|pdf)$/.test(name))).toBe(true);
      expect(stored).toHaveLength(2);
    });
  },
);
