import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { processAvatarImage } from "./avatar-upload.js";

function photo(width: number, height: number) {
  return sharp({
    create: { width, height, channels: 3, background: "#14614f" },
  });
}

describe("processAvatarImage", () => {
  it.each(["jpeg", "png", "webp"] as const)(
    "turns a %s photo into a square WebP",
    async (format) => {
      const input = await photo(900, 600).toFormat(format).toBuffer();
      const meta = await sharp(await processAvatarImage(input)).metadata();
      expect(meta).toMatchObject({ format: "webp", width: 512, height: 512 });
    },
  );

  it("drops the metadata of the photo", async () => {
    const input = await photo(200, 200)
      .withExif({ IFD0: { Artist: "Someone" } })
      .jpeg()
      .toBuffer();
    expect((await sharp(input).metadata()).exif).toBeDefined();
    const meta = await sharp(await processAvatarImage(input)).metadata();
    expect(meta.exif).toBeUndefined();
  });

  it("rejects a photo under 64 pixels", async () => {
    const input = await photo(63, 200).png().toBuffer();
    await expect(processAvatarImage(input)).rejects.toThrow("image_too_small");
  });

  it("rejects formats that are not photos, and broken files", async () => {
    const svg = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"/>',
    );
    await expect(processAvatarImage(svg)).rejects.toThrow("invalid_image");
    await expect(processAvatarImage(Buffer.from("nope"))).rejects.toThrow();
  });
});
