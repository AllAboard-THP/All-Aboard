import sharp from "sharp";
import type { CoverImages } from "../lib/project-cover-storage.js";

export const COVER_MAX_BYTES = 5 * 1024 * 1024;
export const COVER_MIN = { width: 800, height: 450 };
/** A small file can hold a huge picture. Phones go up to 50 million pixels. */
export const COVER_MAX_PIXELS = 60_000_000;

/** What the file holds, whatever its name says (sharp also reads SVG, GIF...). */
const ACCEPTED_FORMATS = new Set(["jpeg", "png", "webp"]);

export type CoverImageError = "invalid_image" | "image_too_small" | "image_too_large";

/**
 * The three sizes of a cover, cropped to 16:9 around the centre, upright and
 * without metadata (EXIF, location). See-through areas turn white: most logos
 * and diagrams are drawn for a light page.
 */
export async function processCoverImage(
  file: Buffer,
): Promise<{ images: CoverImages } | { error: CoverImageError }> {
  if (file.length > COVER_MAX_BYTES) return { error: "image_too_large" };
  try {
    // Reads the header only.
    const meta = await sharp(file, { limitInputPixels: false }).metadata();
    if (!ACCEPTED_FORMATS.has(meta.format)) return { error: "invalid_image" };
    if (meta.width * meta.height > COVER_MAX_PIXELS) return { error: "image_too_large" };
    const { width, height } = meta.autoOrient;
    if (width < COVER_MIN.width || height < COVER_MIN.height) return { error: "image_too_small" };

    const { data, info } = await sharp(file, {
      failOn: "error",
      limitInputPixels: COVER_MAX_PIXELS,
    })
      .autoOrient()
      .resize(1600, 900, { fit: "cover", position: "centre" })
      .flatten({ background: "#ffffff" })
      .toColourspace("srgb")
      .raw()
      .toBuffer({ resolveWithObject: true });
    const cropped = () =>
      sharp(data, {
        raw: { width: info.width, height: info.height, channels: info.channels },
      });
    const [page, thumb, share] = await Promise.all([
      cropped().webp({ quality: 82 }).toBuffer(),
      cropped().resize(480, 270).webp({ quality: 78 }).toBuffer(),
      cropped()
        .resize(1200, 630, { fit: "cover", position: "centre" })
        .jpeg({ quality: 84 })
        .toBuffer(),
    ]);
    return { images: { page, thumb, share } };
  } catch {
    return { error: "invalid_image" };
  }
}
