/** Cover of a project (projects.md, slice 13). Same limits as the API. */
export const COVER_MAX_BYTES = 5 * 1024 * 1024;
export const COVER_MIN = { width: 800, height: 450 };
export const COVER_ALT_MAX = 140;
export const COVER_TYPES = ["image/jpeg", "image/png", "image/webp"];

/** `page` 1600 × 900, `thumb` 480 × 270, `share` 1200 × 630 in JPEG. */
export type CoverFormat = "page" | "thumb" | "share";

export function coverSrc(projectId: string, version: string, format: CoverFormat = "page"): string {
  const path = `/api/projects/${encodeURIComponent(projectId)}/cover/${encodeURIComponent(version)}`;
  return format === "page" ? path : `${path}?format=${format}`;
}

/** Why a picture was refused, under `projects.form.coverError`. */
export const COVER_ERRORS = ["invalid", "tooSmall", "tooLarge", "tooMany", "unknown"] as const;
export type CoverError = (typeof COVER_ERRORS)[number];

export function isCoverError(value: unknown): value is CoverError {
  return COVER_ERRORS.includes(value as CoverError);
}

/** The generic texts of these codes speak of profile photos and of +1s. */
const CODE_TO_ERROR: Partial<Record<string, CoverError>> = {
  invalid_image: "invalid",
  image_too_small: "tooSmall",
  image_too_large: "tooLarge",
  rate_limited: "tooMany",
};

export function coverErrorOf(code: string | undefined): CoverError {
  return (code && CODE_TO_ERROR[code]) || "unknown";
}
