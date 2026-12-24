import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  type S3Client,
} from "@aws-sdk/client-s3";
import { isUuid } from "../auth/passkey/config.js";
import {
  getMessageMediaStorageMode,
  readS3MediaConfig,
  type S3MediaConfig,
} from "./media-storage/index.js";
import { createS3Client, isS3NotFound } from "./media-storage/s3-provider.js";

/** Where the API serves avatars, whatever the storage behind. */
export const AVATAR_PUBLIC_PATH = "/uploads/avatars";

const AVATAR_CONTENT_TYPE = "image/webp";
/** Next to the `messages/` prefix of the chat media, which `media:gc` cleans. */
const AVATAR_S3_PREFIX = "avatars";

const apiRoot = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
);

export function getAvatarStorageDir(): string {
  const configured = process.env.AVATAR_STORAGE_DIR?.trim();
  if (configured) {
    return path.isAbsolute(configured)
      ? configured
      : path.join(apiRoot, configured);
  }
  return path.join(apiRoot, "data", "uploads", "avatars");
}

type RequestLike = {
  headers: Record<string, string | string[] | undefined>;
};

function headerValue(
  value: string | string[] | undefined,
): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/**
 * Public URL prefix of the avatars (no trailing slash). The web server calls
 * the API on an internal host that browsers cannot reach, so in production the
 * prefix has to be configured: null when it is not.
 */
export function resolveAvatarPublicBaseUrl(
  request: RequestLike,
): string | null {
  const configured = process.env.AVATAR_PUBLIC_BASE_URL?.trim();
  if (configured) {
    return configured.replace(/\/$/, "");
  }
  if (process.env.NODE_ENV === "production") {
    return null;
  }
  const host =
    headerValue(request.headers.host) ??
    `127.0.0.1:${process.env.PORT ?? 4000}`;
  const proto = headerValue(request.headers["x-forwarded-proto"]) ?? "http";
  return `${proto}://${host}${AVATAR_PUBLIC_PATH}`;
}

function avatarFileName(userId: string): string {
  return `${userId}.webp`;
}

/** The member of `<user id>.webp`, or null for any other file name. */
export function userIdFromAvatarFileName(fileName: string): string | null {
  const userId = fileName.endsWith(".webp") ? fileName.slice(0, -5) : "";
  return isUuid(userId) ? userId.toLowerCase() : null;
}

/** The version makes browsers fetch a new photo, stored under the same name. */
export function buildAvatarPublicUrl(
  baseUrl: string,
  userId: string,
  updatedAt: Date,
): string {
  return `${baseUrl.replace(/\/$/, "")}/${avatarFileName(userId)}?v=${updatedAt.getTime()}`;
}

/** One WebP image per member: saving again replaces it. */
export interface AvatarStorage {
  save(userId: string, image: Buffer): Promise<void>;
  /** The image, or null when the member has none. */
  read(userId: string): Promise<Buffer | null>;
  /** Succeeds when there is nothing to delete. */
  delete(userId: string): Promise<void>;
}

function isFileNotFound(error: unknown): boolean {
  return (error as NodeJS.ErrnoException).code === "ENOENT";
}

export const localAvatarStorage: AvatarStorage = {
  async save(userId, image) {
    const dir = getAvatarStorageDir();
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, avatarFileName(userId)), image);
  },
  async read(userId) {
    try {
      return await fs.readFile(
        path.join(getAvatarStorageDir(), avatarFileName(userId)),
      );
    } catch (error) {
      if (isFileNotFound(error)) return null;
      throw error;
    }
  },
  async delete(userId) {
    try {
      await fs.unlink(path.join(getAvatarStorageDir(), avatarFileName(userId)));
    } catch (error) {
      if (!isFileNotFound(error)) throw error;
    }
  },
};

export function createS3AvatarStorage(
  config: S3MediaConfig,
  client: S3Client = createS3Client(config),
): AvatarStorage {
  const object = (userId: string) => ({
    Bucket: config.bucket,
    Key: `${AVATAR_S3_PREFIX}/${avatarFileName(userId)}`,
  });
  return {
    async save(userId, image) {
      await client.send(
        new PutObjectCommand({
          ...object(userId),
          Body: image,
          ContentType: AVATAR_CONTENT_TYPE,
          ContentLength: image.length,
        }),
      );
    },
    async read(userId) {
      try {
        const res = await client.send(new GetObjectCommand(object(userId)));
        return res.Body ? Buffer.from(await res.Body.transformToByteArray()) : null;
      } catch (error) {
        if (isS3NotFound(error)) return null;
        throw error;
      }
    },
    async delete(userId) {
      await client.send(new DeleteObjectCommand(object(userId)));
    },
  };
}

let s3Storage: AvatarStorage | null = null;

/** Same choice as the chat media: `MESSAGE_MEDIA_STORAGE`, `S3_*`. */
export function getAvatarStorage(): AvatarStorage {
  if (getMessageMediaStorageMode() === "local") {
    return localAvatarStorage;
  }
  s3Storage ??= createS3AvatarStorage(readS3MediaConfig());
  return s3Storage;
}
