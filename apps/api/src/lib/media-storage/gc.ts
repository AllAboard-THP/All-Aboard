import fs from "node:fs/promises";
import path from "node:path";

import { ListObjectsV2Command, type S3Client } from "@aws-sdk/client-s3";

import type { S3MediaConfig } from "./config.js";

/**
 * #241: media retention. A media object lives as long as a message references
 * it. Deleting a message removes its object at once; this cleanup removes
 * what is left behind: a failed delete, an aborted upload, or the messages of
 * a deleted user or conversation (their rows go by cascade, not their files).
 */

/** Objects younger than this are kept: their message may still be inserting. */
export const MEDIA_GC_MIN_AGE_MS = 24 * 60 * 60 * 1000;

export type StoredMediaObject = {
  /** Attachment key, as stored in `messages.attachment_key` (no bucket prefix). */
  key: string;
  lastModified: Date;
};

export type MediaGcResult = {
  scanned: number;
  referenced: number;
  /** Unreferenced but younger than the minimum age. */
  tooRecent: number;
  orphans: string[];
  deleted: number;
  failed: Array<{ key: string; error: string }>;
  dryRun: boolean;
};

export async function collectMediaGarbage(options: {
  objects: AsyncIterable<StoredMediaObject>;
  referencedKeys: ReadonlySet<string>;
  remove: (key: string) => Promise<void>;
  dryRun: boolean;
  now?: Date;
  minAgeMs?: number;
}): Promise<MediaGcResult> {
  const now = options.now ?? new Date();
  const minAgeMs = options.minAgeMs ?? MEDIA_GC_MIN_AGE_MS;
  const result: MediaGcResult = {
    scanned: 0,
    referenced: 0,
    tooRecent: 0,
    orphans: [],
    deleted: 0,
    failed: [],
    dryRun: options.dryRun,
  };

  for await (const object of options.objects) {
    result.scanned += 1;
    if (options.referencedKeys.has(object.key)) {
      result.referenced += 1;
      continue;
    }
    if (now.getTime() - object.lastModified.getTime() < minAgeMs) {
      result.tooRecent += 1;
      continue;
    }
    result.orphans.push(object.key);
    if (options.dryRun) {
      continue;
    }
    try {
      await options.remove(object.key);
      result.deleted += 1;
    } catch (error) {
      result.failed.push({
        key: object.key,
        error: error instanceof Error ? error.message : "delete_failed",
      });
    }
  }
  return result;
}

/** Files under the local media directory (development, `MESSAGE_MEDIA_STORAGE=local`). */
export async function* listLocalMediaObjects(
  storageDir: string,
): AsyncGenerator<StoredMediaObject> {
  async function* walk(dir: string): AsyncGenerator<StoredMediaObject> {
    let entries;
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
      throw error;
    }
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        yield* walk(fullPath);
      } else if (entry.isFile()) {
        const stat = await fs.stat(fullPath);
        yield {
          key: path.relative(storageDir, fullPath).split(path.sep).join("/"),
          lastModified: stat.mtime,
        };
      }
    }
  }
  yield* walk(storageDir);
}

/** Objects under the configured key prefix of the bucket. */
export async function* listS3MediaObjects(
  client: Pick<S3Client, "send">,
  config: Pick<S3MediaConfig, "bucket" | "keyPrefix">,
): AsyncGenerator<StoredMediaObject> {
  const prefix = config.keyPrefix.replace(/^\/+|\/+$/g, "");
  const listPrefix = prefix ? `${prefix}/` : undefined;
  let continuationToken: string | undefined;
  do {
    const page = await client.send(
      new ListObjectsV2Command({
        Bucket: config.bucket,
        Prefix: listPrefix,
        ContinuationToken: continuationToken,
      }),
    );
    for (const object of page.Contents ?? []) {
      if (!object.Key || object.Key.endsWith("/")) continue;
      yield {
        key: listPrefix ? object.Key.slice(listPrefix.length) : object.Key,
        lastModified: object.LastModified ?? new Date(),
      };
    }
    continuationToken = page.IsTruncated ? page.NextContinuationToken : undefined;
  } while (continuationToken);
}
