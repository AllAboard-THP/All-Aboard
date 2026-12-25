import type { S3Client } from "@aws-sdk/client-s3";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { S3MediaConfig } from "./media-storage/index.js";
import {
  createS3ProjectCoverStorage,
  getProjectCoverStorage,
  localProjectCoverStorage,
} from "./project-cover-storage.js";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("S3 storage of project covers", () => {
  it("keeps three files per version, away from the chat media", async () => {
    const objects = new Map<string, { Body: Buffer; ContentType: string }>();
    const send = async (command: { constructor: { name: string }; input: never }) => {
      const input = command.input as { Bucket: string; Key: string; Body: Buffer; ContentType: string };
      expect(input.Bucket).toBe("allaboard-media");
      if (command.constructor.name === "PutObjectCommand") objects.set(input.Key, input);
      if (command.constructor.name === "DeleteObjectCommand") objects.delete(input.Key);
      if (command.constructor.name !== "GetObjectCommand") return {};
      const found = objects.get(input.Key);
      if (!found) throw Object.assign(new Error("missing"), { name: "NoSuchKey" });
      return { Body: { transformToByteArray: async () => new Uint8Array(found.Body) } };
    };
    const storage = createS3ProjectCoverStorage(
      { bucket: "allaboard-media", keyPrefix: "messages" } as S3MediaConfig,
      { send } as unknown as S3Client,
    );
    const images = {
      page: Buffer.from("page"),
      thumb: Buffer.from("thumb"),
      share: Buffer.from("share"),
    };
    await storage.save("p", "v", images);
    expect([...objects].map(([key, object]) => [key, object.ContentType])).toEqual([
      ["projects/p/v.webp", "image/webp"],
      ["projects/p/v-thumb.webp", "image/webp"],
      ["projects/p/v.jpg", "image/jpeg"],
    ]);
    expect(await storage.read("p", "v", "share")).toEqual(images.share);
    await storage.delete("p", "v");
    expect(objects.size).toBe(0);
    expect(await storage.read("p", "v", "page")).toBeNull();
  });

  it("follows the storage of the chat media", () => {
    vi.stubEnv("MESSAGE_MEDIA_STORAGE", "");
    expect(getProjectCoverStorage()).toBe(localProjectCoverStorage);
    vi.stubEnv("MESSAGE_MEDIA_STORAGE", "s3");
    vi.stubEnv("S3_BUCKET", "allaboard-media");
    vi.stubEnv("S3_ACCESS_KEY", "key");
    vi.stubEnv("S3_SECRET_KEY", "secret");
    expect(getProjectCoverStorage()).not.toBe(localProjectCoverStorage);
  });
});
