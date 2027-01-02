/**
 * Images served by the API itself (profile photos, project covers): a folder on
 * disk, or a prefix of the media bucket next to the chat's `messages/`, which
 * `media:gc` cleans.
 */
import fs from "node:fs/promises";
import path from "node:path";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  type S3Client,
} from "@aws-sdk/client-s3";
import type { S3MediaConfig } from "./media-storage/index.js";
import { createS3Client, isS3NotFound } from "./media-storage/s3-provider.js";

/** Names come from ids the caller checked, never from a request as it is. */
export interface ImageFileStorage {
  save(name: string, image: Buffer, contentType: string): Promise<void>;
  /** The image, or null when there is none. */
  read(name: string): Promise<Buffer | null>;
  /** Succeeds when there is nothing to delete. */
  delete(name: string): Promise<void>;
}

function isFileNotFound(error: unknown): boolean {
  return (error as NodeJS.ErrnoException).code === "ENOENT";
}

export function createLocalImageStorage(dir: () => string): ImageFileStorage {
  const file = (name: string) => path.join(dir(), name);
  return {
    async save(name, image) {
      await fs.mkdir(path.dirname(file(name)), { recursive: true });
      await fs.writeFile(file(name), image);
    },
    async read(name) {
      try {
        return await fs.readFile(file(name));
      } catch (error) {
        if (isFileNotFound(error)) return null;
        throw error;
      }
    },
    async delete(name) {
      try {
        await fs.unlink(file(name));
      } catch (error) {
        if (!isFileNotFound(error)) throw error;
      }
    },
  };
}

export function createS3ImageStorage(
  config: S3MediaConfig,
  prefix: string,
  client: S3Client = createS3Client(config),
): ImageFileStorage {
  const object = (name: string) => ({ Bucket: config.bucket, Key: `${prefix}/${name}` });
  return {
    async save(name, image, contentType) {
      await client.send(
        new PutObjectCommand({
          ...object(name),
          Body: image,
          ContentType: contentType,
          ContentLength: image.length,
        }),
      );
    },
    async read(name) {
      try {
        const res = await client.send(new GetObjectCommand(object(name)));
        return res.Body ? Buffer.from(await res.Body.transformToByteArray()) : null;
      } catch (error) {
        if (isS3NotFound(error)) return null;
        throw error;
      }
    },
    async delete(name) {
      await client.send(new DeleteObjectCommand(object(name)));
    },
  };
}
