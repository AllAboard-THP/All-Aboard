import { randomBytes, randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import sharp from "sharp";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { PublicUserResponse, UploadAvatarResponse } from "@allaboard/types";
import { buildApp } from "../app";
import { users } from "../db/schema";
import { seedUsers } from "../db/seed";
import { localAvatarStorage } from "../lib/avatar-storage.js";
import { ensureMigrated } from "../test/ensure-migrated.js";

const seedPassword =
  process.env.DEV_SEED_PASSWORD?.trim() ||
  process.env.MVP_LOGIN_PASSWORD?.trim() ||
  "";

/** Noise does not compress: the file is as heavy as a detailed photo. */
function noisyPhoto(size: number): Promise<Buffer> {
  return sharp(randomBytes(size * size * 3), {
    raw: { width: size, height: size, channels: 3 },
  })
    .jpeg({ quality: 90 })
    .toBuffer();
}

describe.skipIf(!process.env.DATABASE_URL || !seedPassword)(
  "avatar routes (database)",
  () => {
    let pool: pg.Pool;
    let app: Awaited<ReturnType<typeof buildApp>>;
    let memberId: string;
    let headers: { authorization: string };
    let storageDir: string;

    const upload = (imageBase64: string, mimeType = "image/jpeg") =>
      app.inject({
        method: "POST",
        url: "/users/me/avatar",
        headers,
        payload: { imageBase64, mimeType },
      });

    const publicAvatarUrl = async () => {
      const res = await app.inject({ method: "GET", url: `/users/${memberId}` });
      return (JSON.parse(res.payload) as PublicUserResponse).profile.avatarUrl;
    };

    const openImage = (avatarUrl: string) => {
      const { pathname, search } = new URL(avatarUrl);
      return app.inject({ method: "GET", url: `${pathname}${search}` });
    };

    beforeAll(async () => {
      storageDir = await fs.mkdtemp(path.join(os.tmpdir(), "allaboard-avatars-"));
      vi.stubEnv("AVATAR_STORAGE_DIR", storageDir);
      pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
      const db = drizzle(pool);
      await ensureMigrated(process.env.DATABASE_URL!);
      app = await buildApp({ pool });
      const email = `avatar-${randomUUID()}@test.local`;
      await seedUsers(db, [
        { email, role: "student", password: seedPassword, fullName: "Ada" },
      ]);
      const [row] = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.email, email));
      memberId = row!.id;
      // As issued at login: the subject is the user id.
      headers = {
        authorization: `Bearer ${app.jwt.sign({ sub: memberId, role: "student" })}`,
      };
    });

    afterEach(() => {
      vi.restoreAllMocks();
    });

    afterAll(async () => {
      await app.close();
      await pool.end();
      await fs.rm(storageDir, { recursive: true, force: true });
      vi.unstubAllEnvs();
    });

    it("shows an uploaded photo on the public profile, until it is removed", async () => {
      const photo = await noisyPhoto(1_200);
      expect(photo.length).toBeGreaterThan(1024 * 1024);

      const res = await upload(photo.toString("base64"));
      expect(res.statusCode, res.payload).toBe(200);
      const { avatarUrl } = JSON.parse(res.payload) as UploadAvatarResponse;
      expect(await publicAvatarUrl()).toBe(avatarUrl);

      const image = await openImage(avatarUrl);
      expect(image.statusCode).toBe(200);
      expect(image.headers["content-type"]).toBe("image/webp");
      expect(await sharp(image.rawPayload).metadata()).toMatchObject({
        format: "webp",
        width: 512,
        height: 512,
      });

      const removed = await app.inject({
        method: "DELETE",
        url: "/users/me/avatar",
        headers,
      });
      expect(removed.statusCode, removed.payload).toBe(200);
      expect(await publicAvatarUrl()).toBeUndefined();
      expect((await openImage(avatarUrl)).statusCode).toBe(404);
    });

    it("gives a replaced photo a new address", async () => {
      const first = await upload((await noisyPhoto(100)).toString("base64"));
      const second = await upload((await noisyPhoto(100)).toString("base64"));
      const urls = [first, second].map(
        (res) => (JSON.parse(res.payload) as UploadAvatarResponse).avatarUrl,
      );
      expect(urls[0]).not.toBe(urls[1]);
      expect(await fs.readdir(storageDir)).toEqual([`${memberId}.webp`]);
    });

    it("refuses a file that is not a usable photo", async () => {
      const tiny = await noisyPhoto(32);
      const cases = [
        [await upload(tiny.toString("base64")), "image_too_small"],
        [await upload(Buffer.from("text").toString("base64")), "invalid_image"],
        [await upload(tiny.toString("base64"), "image/gif"), "invalid_body"],
      ] as const;
      for (const [res, error] of cases) {
        expect(res.statusCode).toBe(400);
        expect(JSON.parse(res.payload)).toEqual({ error });
      }
    });

    it("refuses uploads in production while the public address is not set", async () => {
      vi.stubEnv("NODE_ENV", "production");
      vi.stubEnv("AVATAR_PUBLIC_BASE_URL", "");
      try {
        const res = await upload("aaaa");
        expect(res.statusCode).toBe(503);
        expect(JSON.parse(res.payload)).toEqual({
          error: "avatar_url_unconfigured",
        });
      } finally {
        vi.stubEnv("NODE_ENV", "test");
      }
    });

    it("keeps the photo on the profile when the storage cannot delete it", async () => {
      await upload((await noisyPhoto(100)).toString("base64"));
      const before = await publicAvatarUrl();
      vi.spyOn(console, "error").mockImplementation(() => undefined);
      vi.spyOn(localAvatarStorage, "delete").mockRejectedValue(new Error("down"));
      const res = await app.inject({
        method: "DELETE",
        url: "/users/me/avatar",
        headers,
      });
      expect(res.statusCode).toBe(500);
      expect(before).toBeDefined();
      expect(await publicAvatarUrl()).toBe(before);
    });

    it("needs a session, and serves nothing but photos of members", async () => {
      for (const method of ["POST", "DELETE"] as const) {
        const res = await app.inject({ method, url: "/users/me/avatar" });
        expect(res.statusCode).toBe(401);
      }
      for (const name of [
        `${randomUUID()}.webp`,
        "..%2F..%2Fpackage.json",
        "nope.webp",
      ]) {
        const res = await app.inject({
          method: "GET",
          url: `/uploads/avatars/${name}`,
        });
        expect(res.statusCode, name).toBe(404);
      }
    });
  },
);
