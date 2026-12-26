import sharp from "sharp";

import {
  AVATAR_MIN_DIMENSION,
  AVATAR_OUTPUT_SIZE,
} from "./avatar-upload-rules.js";

/** What the file holds, whatever MIME type came with it (sharp also reads SVG, GIF...). */
const ACCEPTED_FORMATS = new Set(["jpeg", "png", "webp"]);

/** Square WebP of the photo, upright and without its metadata (EXIF, location). */
export async function processAvatarImage(buffer: Buffer): Promise<Buffer> {
  const pipeline = sharp(buffer, { failOn: "error" }).rotate();
  const meta = await pipeline.metadata();

  if (!ACCEPTED_FORMATS.has(meta.format)) {
    throw new Error("invalid_image");
  }
  if (
    meta.width < AVATAR_MIN_DIMENSION ||
    meta.height < AVATAR_MIN_DIMENSION
  ) {
    throw new Error("image_too_small");
  }

  return pipeline
    .resize(AVATAR_OUTPUT_SIZE, AVATAR_OUTPUT_SIZE, {
      fit: "cover",
      position: "centre",
    })
    .webp({ quality: 85 })
    .toBuffer();
}
