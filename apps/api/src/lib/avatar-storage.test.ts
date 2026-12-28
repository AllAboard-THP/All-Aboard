import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  type S3Client,
} from "@aws-sdk/client-s3";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  buildAvatarPublicUrl,
  createS3AvatarStorage,
  getAvatarStorage,
  localAvatarStorage,
  resolveAvatarPublicBaseUrl,
  userIdFromAvatarFileName,
} from "./avatar-storage.js";
import type { S3MediaConfig } from "./media-storage/index.js";

const userId = "0b6d8a0e-3f0e-4c57-9d5c-0d6f3b1f8a11";
const image = Buffer.from("webp bytes");

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("avatar URLs", () => {
  it("adds a version, so that browsers fetch a new photo", () => {
    expect(
      buildAvatarPublicUrl(
        "https://api.example.com/uploads/avatars/",
        userId,
        new Date(1_750_000_000_000),
      ),
    ).toBe(
      `https://api.example.com/uploads/avatars/${userId}.webp?v=1750000000000`,
    );
  });

  it("uses the host of the request in development only", () => {
    const request = { headers: { host: "127.0.0.1:4000" } };
    vi.stubEnv("AVATAR_PUBLIC_BASE_URL", "");
    expect(resolveAvatarPublicBaseUrl(request)).toBe(
      "http://127.0.0.1:4000/uploads/avatars",
    );

    vi.stubEnv("NODE_ENV", "production");
    expect(resolveAvatarPublicBaseUrl(request)).toBeNull();

    vi.stubEnv(
      "AVATAR_PUBLIC_BASE_URL",
      "https://api.example.com/uploads/avatars/",
    );
    expect(resolveAvatarPublicBaseUrl(request)).toBe(
      "https://api.example.com/uploads/avatars",
    );
  });

  it("reads the member from the file name, and refuses anything else", () => {
    expect(userIdFromAvatarFileName(`${userId}.webp`)).toBe(userId);
    for (const name of [userId, `${userId}.png`, "../secret.webp", ".webp"]) {
      expect(userIdFromAvatarFileName(name)).toBeNull();
    }
  });
});

describe("local avatar storage", () => {
  let dir: string;

  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), "allaboard-avatars-"));
    // Created on the first upload.
    vi.stubEnv("AVATAR_STORAGE_DIR", path.join(dir, "avatars"));
  });

  afterEach(async () => {
    await fs.rm(dir, { recursive: true, force: true });
  });

  it("saves, replaces, reads and deletes the photo of a member", async () => {
    expect(await localAvatarStorage.read(userId)).toBeNull();
    await localAvatarStorage.save(userId, Buffer.from("old"));
    await localAvatarStorage.save(userId, image);
    expect(await localAvatarStorage.read(userId)).toEqual(image);
    await localAvatarStorage.delete(userId);
    expect(await localAvatarStorage.read(userId)).toBeNull();
    await expect(localAvatarStorage.delete(userId)).resolves.toBeUndefined();
  });
});

describe("S3 avatar storage", () => {
  const config = { bucket: "allaboard-media", keyPrefix: "messages" } as S3MediaConfig;
  const object = { Bucket: "allaboard-media", Key: `avatars/${userId}.webp` };

  function storageWith(send: (command: unknown) => Promise<unknown>) {
    return createS3AvatarStorage(config, { send } as unknown as S3Client);
  }

  it("keeps photos in their own folder, away from the chat media", async () => {
    const send = vi.fn<(command: unknown) => Promise<unknown>>(async () => ({
      Body: { transformToByteArray: async () => new Uint8Array(image) },
    }));
    const storage = storageWith(send);
    await storage.save(userId, image);
    expect(await storage.read(userId)).toEqual(image);
    await storage.delete(userId);

    const [put, get, remove] = send.mock.calls.map(([command]) => command);
    expect(put).toBeInstanceOf(PutObjectCommand);
    expect((put as PutObjectCommand).input).toMatchObject({
      ...object,
      Body: image,
      ContentType: "image/webp",
    });
    expect(get).toBeInstanceOf(GetObjectCommand);
    expect((get as GetObjectCommand).input).toEqual(object);
    expect(remove).toBeInstanceOf(DeleteObjectCommand);
    expect((remove as DeleteObjectCommand).input).toEqual(object);
  });

  it("has no photo when the object is missing, and reports other failures", async () => {
    const missing = storageWith(async () => {
      throw Object.assign(new Error("missing"), { name: "NoSuchKey" });
    });
    expect(await missing.read(userId)).toBeNull();

    const refused = storageWith(async () => {
      throw Object.assign(new Error("refused"), { name: "AccessDenied" });
    });
    await expect(refused.read(userId)).rejects.toThrow("refused");
  });

  it("follows the storage of the chat media", () => {
    vi.stubEnv("MESSAGE_MEDIA_STORAGE", "");
    expect(getAvatarStorage()).toBe(localAvatarStorage);
    vi.stubEnv("MESSAGE_MEDIA_STORAGE", "s3");
    vi.stubEnv("S3_BUCKET", "allaboard-media");
    vi.stubEnv("S3_ACCESS_KEY", "key");
    vi.stubEnv("S3_SECRET_KEY", "secret");
    expect(getAvatarStorage()).not.toBe(localAvatarStorage);
  });
});
