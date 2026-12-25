/**
 * Files of the project covers (Docs/product/projects.md, slice 13):
 * `projects/{projectId}/{version}…`, a new version at each upload.
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { S3Client } from "@aws-sdk/client-s3";
import {
  createLocalImageStorage,
  createS3ImageStorage,
  type ImageFileStorage,
} from "./image-file-storage.js";
import {
  getMessageMediaStorageMode,
  readS3MediaConfig,
  type S3MediaConfig,
} from "./media-storage/index.js";

export const COVER_FORMATS = {
  /** Project page. */
  page: { suffix: ".webp", contentType: "image/webp" },
  /** Hub. */
  thumb: { suffix: "-thumb.webp", contentType: "image/webp" },
  /** Link previews: several networks do not read WebP. */
  share: { suffix: ".jpg", contentType: "image/jpeg" },
} as const;

export type CoverFormat = keyof typeof COVER_FORMATS;
export type CoverImages = Record<CoverFormat, Buffer>;

const FORMATS = Object.keys(COVER_FORMATS) as CoverFormat[];

const apiRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

function localDir(): string {
  const configured = process.env.PROJECT_COVER_STORAGE_DIR?.trim();
  return configured ? path.resolve(apiRoot, configured) : (
      path.join(apiRoot, "data", "uploads", "projects")
    );
}

export type ProjectCoverStorage = {
  save(projectId: string, version: string, images: CoverImages): Promise<void>;
  read(projectId: string, version: string, format: CoverFormat): Promise<Buffer | null>;
  delete(projectId: string, version: string): Promise<void>;
};

function coverStorage(files: ImageFileStorage): ProjectCoverStorage {
  const name = (projectId: string, version: string, format: CoverFormat) =>
    `${projectId}/${version}${COVER_FORMATS[format].suffix}`;
  return {
    async save(projectId, version, images) {
      await Promise.all(
        FORMATS.map((format) =>
          files.save(
            name(projectId, version, format),
            images[format],
            COVER_FORMATS[format].contentType,
          ),
        ),
      );
    },
    read: (projectId, version, format) => files.read(name(projectId, version, format)),
    async delete(projectId, version) {
      await Promise.all(FORMATS.map((format) => files.delete(name(projectId, version, format))));
    },
  };
}

export const localProjectCoverStorage = coverStorage(createLocalImageStorage(localDir));

export function createS3ProjectCoverStorage(
  config: S3MediaConfig,
  client?: S3Client,
): ProjectCoverStorage {
  return coverStorage(createS3ImageStorage(config, "projects", client));
}

let s3Storage: ProjectCoverStorage | null = null;

/** Same choice as the chat media: `MESSAGE_MEDIA_STORAGE`, `S3_*`. */
export function getProjectCoverStorage(): ProjectCoverStorage {
  if (getMessageMediaStorageMode() === "local") return localProjectCoverStorage;
  s3Storage ??= createS3ProjectCoverStorage(readS3MediaConfig());
  return s3Storage;
}
