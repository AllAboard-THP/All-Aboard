/**
 * #241 lot 3 — images and PDF in the chat: what the composer accepts.
 * Mirrors the API rules (apps/api message-media-upload-rules).
 */

export const CHAT_ATTACHMENT_MAX_BYTES = 10 * 1024 * 1024;

export const CHAT_IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"] as const;
export const CHAT_FILE_TYPES = ["application/pdf"] as const;

/** Value for `<input type="file" accept>`. */
export const CHAT_ATTACHMENT_ACCEPT = [...CHAT_IMAGE_TYPES, ...CHAT_FILE_TYPES].join(",");

export type ChatAttachmentKind = "image" | "file";

export type ChatAttachmentError = "invalid_type" | "too_large";

export function attachmentKindFor(mimeType: string): ChatAttachmentKind | null {
  if ((CHAT_IMAGE_TYPES as readonly string[]).includes(mimeType)) return "image";
  if ((CHAT_FILE_TYPES as readonly string[]).includes(mimeType)) return "file";
  return null;
}

export function validateChatAttachment(file: {
  type: string;
  size: number;
}): ChatAttachmentError | null {
  if (!attachmentKindFor(file.type)) return "invalid_type";
  if (file.size <= 0 || file.size > CHAT_ATTACHMENT_MAX_BYTES) return "too_large";
  return null;
}

/** "350 Ko", "1,2 Mo" (fr) or "350 KB", "1.2 MB" (en). */
export function formatFileSize(bytes: number, locale = "fr-FR"): string {
  const fr = locale.toLowerCase().startsWith("fr");
  const units = fr ? ["o", "Ko", "Mo", "Go"] : ["B", "KB", "MB", "GB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  const digits = unit === 0 || value >= 10 ? 0 : 1;
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: digits }).format(value);
  return `${number} ${units[unit]}`;
}
