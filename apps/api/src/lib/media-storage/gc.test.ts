import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { ListObjectsV2Command } from "@aws-sdk/client-s3";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  collectMediaGarbage,
  listLocalMediaObjects,
  listS3MediaObjects,
  MEDIA_GC_MIN_AGE_MS,
  type StoredMediaObject,
} from "./gc.js";

const now = new Date("2026-12-18T12:00:00Z");
const old = new Date(now.getTime() - MEDIA_GC_MIN_AGE_MS - 1);
const recent = new Date(now.getTime() - 60_000);

async function* from(objects: StoredMediaObject[]) {
  yield* objects;
}

describe("collectMediaGarbage", () => {
  it("deletes old unreferenced objects and keeps the rest", async () => {
    const remove = vi.fn(async () => undefined);
    const result = await collectMediaGarbage({
      objects: from([
        { key: "c1/used.webm", lastModified: old },
        { key: "c1/orphan.webm", lastModified: old },
        { key: "c1/uploading.webm", lastModified: recent },
        { key: "_startup-check/abc", lastModified: old },
      ]),
      referencedKeys: new Set(["c1/used.webm"]),
      remove,
      dryRun: false,
      now,
    });

    expect(remove.mock.calls.map((c) => c[0])).toEqual([
      "c1/orphan.webm",
      "_startup-check/abc",
    ]);
    expect(result).toMatchObject({
      scanned: 4,
      referenced: 1,
      tooRecent: 1,
      orphans: ["c1/orphan.webm", "_startup-check/abc"],
      deleted: 2,
      failed: [],
      dryRun: false,
    });
  });

  it("only lists in dry run, and reports failed deletes", async () => {
    const dry = vi.fn(async () => undefined);
    const dryResult = await collectMediaGarbage({
      objects: from([{ key: "c1/orphan.webm", lastModified: old }]),
      referencedKeys: new Set(),
      remove: dry,
      dryRun: true,
      now,
    });
    expect(dry).not.toHaveBeenCalled();
    expect(dryResult).toMatchObject({ orphans: ["c1/orphan.webm"], deleted: 0 });

    const failing = await collectMediaGarbage({
      objects: from([{ key: "c1/orphan.webm", lastModified: old }]),
      referencedKeys: new Set(),
      remove: async () => {
        throw new Error("AccessDenied");
      },
      dryRun: false,
      now,
    });
    expect(failing).toMatchObject({
      deleted: 0,
      failed: [{ key: "c1/orphan.webm", error: "AccessDenied" }],
    });
  });
});

describe("listLocalMediaObjects", () => {
  let dir: string | null = null;
  afterEach(async () => {
    if (dir) await fs.rm(dir, { recursive: true, force: true });
    dir = null;
  });

  it("yields attachment keys relative to the media dir", async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), "allaboard-gc-"));
    await fs.mkdir(path.join(dir, "conv-1"));
    await fs.writeFile(path.join(dir, "conv-1", "m1.webm"), "x");
    await fs.writeFile(path.join(dir, "conv-1", "m2.m4a"), "y");

    const keys: string[] = [];
    for await (const object of listLocalMediaObjects(dir)) {
      keys.push(object.key);
      expect(object.lastModified).toBeInstanceOf(Date);
    }
    expect(keys.sort()).toEqual(["conv-1/m1.webm", "conv-1/m2.m4a"]);
  });

  it("yields nothing when the dir does not exist", async () => {
    const keys: string[] = [];
    for await (const object of listLocalMediaObjects("/nonexistent/allaboard-gc")) {
      keys.push(object.key);
    }
    expect(keys).toEqual([]);
  });
});

describe("listS3MediaObjects", () => {
  it("pages through the prefix and strips it from the keys", async () => {
    const send = vi
      .fn()
      .mockResolvedValueOnce({
        Contents: [
          { Key: "messages/c1/m1.webm", LastModified: old },
          { Key: "messages/c1/", LastModified: old },
        ],
        IsTruncated: true,
        NextContinuationToken: "page-2",
      })
      .mockResolvedValueOnce({
        Contents: [{ Key: "messages/c2/m2.webm", LastModified: recent }],
        IsTruncated: false,
      });

    const objects: StoredMediaObject[] = [];
    for await (const object of listS3MediaObjects(
      { send } as never,
      { bucket: "allaboard-media-dev", keyPrefix: "messages" },
    )) {
      objects.push(object);
    }

    expect(objects).toEqual([
      { key: "c1/m1.webm", lastModified: old },
      { key: "c2/m2.webm", lastModified: recent },
    ]);
    const [first, second] = send.mock.calls.map((c) => c[0] as ListObjectsV2Command);
    expect(first!.input).toMatchObject({ Bucket: "allaboard-media-dev", Prefix: "messages/" });
    expect(second!.input).toMatchObject({ ContinuationToken: "page-2" });
  });
});
