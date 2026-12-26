import type { AttachmentSource, MessageKind } from "@allaboard/types";

export const MESSAGE_AUDIO_MAX_BYTES = 10 * 1024 * 1024;
export const MESSAGE_VIDEO_MAX_BYTES = 50 * 1024 * 1024;
export const MESSAGE_AUDIO_MAX_DURATION_MS = 300_000;
export const MESSAGE_VIDEO_MAX_DURATION_MS = 180_000;
/** Narrated screen recordings (#197): longer and larger than camera videos. */
export const MESSAGE_SCREEN_MAX_BYTES = 100 * 1024 * 1024;
export const MESSAGE_SCREEN_MAX_DURATION_MS = 300_000;
/** Largest upload of any kind, for the multipart parser limit. */
export const MESSAGE_MEDIA_MAX_BYTES = Math.max(
  MESSAGE_AUDIO_MAX_BYTES,
  MESSAGE_VIDEO_MAX_BYTES,
  MESSAGE_SCREEN_MAX_BYTES,
);

export const AUDIO_ALLOWED_MIME_TYPES = new Set([
  "audio/webm",
  "audio/mp4",
  "audio/ogg",
]);

export const VIDEO_ALLOWED_MIME_TYPES = new Set([
  "video/webm",
  "video/mp4",
]);

/** #241 lot 3: images and PDF picked from the device. */
export const MESSAGE_ATTACHMENT_MAX_BYTES = 10 * 1024 * 1024;

export const IMAGE_ALLOWED_MIME_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
]);

export const FILE_ALLOWED_MIME_TYPES = new Set(["application/pdf"]);

/** Kinds sent as a recording, with a duration. */
export function isRecordedKind(kind: MessageKind): kind is "audio" | "video" {
  return kind === "audio" || kind === "video";
}

/** Kinds sent as a picked file (`source: upload`). */
export function isUploadedKind(kind: MessageKind): kind is "image" | "file" {
  return kind === "image" || kind === "file";
}

export const MESSAGE_ATTACHMENT_NAME_MAX = 200;

/**
 * Keeps the last path segment of a client file name, without control or
 * quote characters, at most 200 characters. Empty → undefined.
 */
export function sanitizeAttachmentName(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const base = raw.split(/[\\/]/).pop() ?? "";
  const cleaned = Array.from(base)
    .filter((char) => {
      const code = char.charCodeAt(0);
      return code > 0x1f && code !== 0x7f && char !== '"';
    })
    .join("")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MESSAGE_ATTACHMENT_NAME_MAX);
  return cleaned || undefined;
}

export type MessageMediaValidationError =
  | "file_too_large"
  | "invalid_file_type"
  | "invalid_duration"
  | "invalid_source"
  | "invalid_media_source"
  | "duration_exceeded"
  | "missing_file";

function bufferStartsWith(buffer: Buffer, bytes: number[]): boolean {
  if (buffer.length < bytes.length) {
    return false;
  }
  return bytes.every((byte, index) => buffer[index] === byte);
}

function bufferContainsAscii(
  buffer: Buffer,
  ascii: string,
  start = 0,
  end?: number,
): boolean {
  const slice = buffer.subarray(start, end);
  return slice.includes(ascii);
}

/** Sniff container format from magic bytes (no external deps). */
export function sniffMediaMimeType(buffer: Buffer): string | null {
  if (buffer.length < 4) {
    return null;
  }

  if (bufferStartsWith(buffer, [0x1a, 0x45, 0xdf, 0xa3])) {
    return "webm";
  }

  if (bufferStartsWith(buffer, [0x4f, 0x67, 0x67, 0x53])) {
    return "audio/ogg";
  }

  if (buffer.length >= 8 && bufferContainsAscii(buffer, "ftyp", 4, 8)) {
    return "mp4";
  }

  if (bufferStartsWith(buffer, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return "image/png";
  }
  if (bufferStartsWith(buffer, [0xff, 0xd8, 0xff])) {
    return "image/jpeg";
  }
  const head = buffer.subarray(0, 12).toString("latin1");
  if (head.startsWith("GIF87a") || head.startsWith("GIF89a")) {
    return "image/gif";
  }
  if (head.startsWith("RIFF") && head.slice(8, 12) === "WEBP") {
    return "image/webp";
  }
  if (head.startsWith("%PDF-")) {
    return "application/pdf";
  }

  return null;
}

export function bufferMatchesMimeType(
  buffer: Buffer,
  mimeType: string,
): boolean {
  const sniffed = sniffMediaMimeType(buffer);
  if (!sniffed) {
    return false;
  }

  if (sniffed === "webm") {
    return mimeType === "audio/webm" || mimeType === "video/webm";
  }

  if (sniffed === "audio/ogg") {
    return mimeType === "audio/ogg";
  }

  if (sniffed === "mp4") {
    return mimeType === "audio/mp4" || mimeType === "video/mp4";
  }

  // Images and PDF: the bytes must say exactly the declared type.
  return sniffed === mimeType;
}

export function allowedMimeTypesForKind(kind: MessageKind): Set<string> {
  if (kind === "audio") return AUDIO_ALLOWED_MIME_TYPES;
  if (kind === "image") return IMAGE_ALLOWED_MIME_TYPES;
  if (kind === "file") return FILE_ALLOWED_MIME_TYPES;
  return VIDEO_ALLOWED_MIME_TYPES;
}

/** Limits depend on the source: a screen recording gets more room than a camera video. */
export function maxBytesFor(
  kind: MessageKind,
  source?: AttachmentSource,
): number {
  if (kind === "audio") return MESSAGE_AUDIO_MAX_BYTES;
  if (isUploadedKind(kind)) return MESSAGE_ATTACHMENT_MAX_BYTES;
  return source === "screen" ? MESSAGE_SCREEN_MAX_BYTES : MESSAGE_VIDEO_MAX_BYTES;
}

export function maxDurationMsFor(
  kind: MessageKind,
  source?: AttachmentSource,
): number {
  if (kind === "audio") return MESSAGE_AUDIO_MAX_DURATION_MS;
  return source === "screen"
    ? MESSAGE_SCREEN_MAX_DURATION_MS
    : MESSAGE_VIDEO_MAX_DURATION_MS;
}

export function validateMessageMediaMimeType(
  kind: MessageKind,
  mimeType: string | undefined,
): MessageMediaValidationError | null {
  if (!mimeType || !allowedMimeTypesForKind(kind).has(mimeType)) {
    return "invalid_file_type";
  }
  return null;
}

export function validateMessageMediaSource(
  kind: MessageKind,
  source: AttachmentSource | undefined,
): MessageMediaValidationError | null {
  if (!source) {
    return "invalid_media_source";
  }
  if (kind === "audio" && source !== "microphone") {
    return "invalid_media_source";
  }
  if (kind === "video" && source !== "camera" && source !== "screen") {
    return "invalid_media_source";
  }
  if (isUploadedKind(kind) && source !== "upload") {
    return "invalid_media_source";
  }
  if (!isUploadedKind(kind) && source === "upload") {
    return "invalid_media_source";
  }
  return null;
}

export function validateMessageMediaSize(
  kind: MessageKind,
  sizeBytes: number,
  source?: AttachmentSource,
): MessageMediaValidationError | null {
  if (sizeBytes <= 0 || sizeBytes > maxBytesFor(kind, source)) {
    return "file_too_large";
  }
  return null;
}

export function validateMessageMediaDuration(
  kind: MessageKind,
  durationMs: number | undefined,
  source?: AttachmentSource,
): MessageMediaValidationError | null {
  if (
    durationMs == null ||
    !Number.isFinite(durationMs) ||
    durationMs <= 0 ||
    durationMs > maxDurationMsFor(kind, source)
  ) {
    return "duration_exceeded";
  }
  return null;
}

export function validateMessageMediaUpload(params: {
  kind: MessageKind;
  mimeType: string | undefined;
  sizeBytes: number;
  durationMs: number | undefined;
  source: AttachmentSource | undefined;
  buffer: Buffer;
}): MessageMediaValidationError | null {
  const mimeError = validateMessageMediaMimeType(params.kind, params.mimeType);
  if (mimeError) {
    return mimeError;
  }

  if (!bufferMatchesMimeType(params.buffer, params.mimeType!)) {
    return "invalid_file_type";
  }

  // The source sets the limits, so it is checked first.
  const sourceError = validateMessageMediaSource(params.kind, params.source);
  if (sourceError) {
    return sourceError;
  }

  const sizeError = validateMessageMediaSize(
    params.kind,
    params.sizeBytes,
    params.source,
  );
  if (sizeError) {
    return sizeError;
  }

  // Images and PDF have no duration.
  if (isUploadedKind(params.kind)) {
    return null;
  }

  const durationError = validateMessageMediaDuration(
    params.kind,
    params.durationMs,
    params.source,
  );
  if (durationError) {
    return durationError === "duration_exceeded" ? "invalid_duration" : durationError;
  }

  return null;
}
