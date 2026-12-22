/**
 * #241 lot 3 — before an image leaves the browser, re-encode JPEG, PNG and
 * WebP through a canvas. This drops their metadata (EXIF, GPS position) and
 * caps the longest side. GIF (animation) and PDF are sent as they are.
 */

/** Longest side kept, in pixels. Larger photos are scaled down. */
export const CHAT_IMAGE_MAX_SIDE = 2560;

const REENCODED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

export function shouldReencodeImage(mimeType: string): boolean {
  return REENCODED_TYPES.has(mimeType);
}

/** Target size keeping the ratio, never upscaled. */
export function fitWithin(
  width: number,
  height: number,
  maxSide = CHAT_IMAGE_MAX_SIDE,
): { width: number; height: number } {
  const longest = Math.max(width, height);
  if (longest <= maxSide) return { width, height };
  const scale = maxSide / longest;
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

/**
 * A copy of `file` without metadata, same type and name, or `file` itself if
 * the type is not re-encoded or the browser cannot do it.
 */
export async function stripImageMetadata(file: File): Promise<File> {
  if (
    !shouldReencodeImage(file.type) ||
    typeof createImageBitmap !== "function" ||
    typeof document === "undefined"
  ) {
    return file;
  }
  try {
    // `from-image` applies the EXIF orientation before it is dropped.
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const size = fitWithin(bitmap.width, bitmap.height);
    const canvas = document.createElement("canvas");
    canvas.width = size.width;
    canvas.height = size.height;
    const context = canvas.getContext("2d");
    if (!context) {
      bitmap.close();
      return file;
    }
    context.drawImage(bitmap, 0, 0, size.width, size.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, file.type, file.type === "image/png" ? undefined : 0.9),
    );
    if (!blob || blob.type !== file.type) return file;
    return new File([blob], file.name, { type: file.type, lastModified: file.lastModified });
  } catch {
    return file;
  }
}
