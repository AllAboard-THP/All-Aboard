export const AVATAR_MAX_BYTES = 5 * 1024 * 1024;
/** Length of `AVATAR_MAX_BYTES` once in base64, padding included. */
export const AVATAR_MAX_BASE64_LENGTH = 4 * Math.ceil(AVATAR_MAX_BYTES / 3);
export const AVATAR_OUTPUT_SIZE = 512;
export const AVATAR_MIN_DIMENSION = 64;

export const AVATAR_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;
