import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { COVER_MAX_BYTES, processCoverImage } from "./project-cover-image.js";

const plain = (width: number, height: number, background = "#14614f") =>
  sharp({ create: { width, height, channels: 3, background } });

async function images(file: Buffer) {
  const result = await processCoverImage(file);
  if ("error" in result) throw new Error(result.error);
  return result.images;
}

/** Colour of one pixel. */
async function pixel(image: Buffer, left: number, top: number) {
  const data = await sharp(image)
    .extract({ left, top, width: 1, height: 1 })
    .removeAlpha()
    .raw()
    .toBuffer();
  return [...data];
}

describe("processCoverImage", () => {
  it.each(["jpeg", "png", "webp"] as const)("makes the three sizes from a %s", async (format) => {
    const made = await images(await plain(1200, 900).toFormat(format).toBuffer());
    const sizes = await Promise.all(
      [made.page, made.thumb, made.share].map(async (image) => {
        const meta = await sharp(image).metadata();
        return [meta.format, meta.width, meta.height];
      }),
    );
    expect(sizes).toEqual([
      ["webp", 1600, 900],
      ["webp", 480, 270],
      ["jpeg", 1200, 630],
    ]);
  });

  it("keeps the centre, and drops the location of the photo", async () => {
    const red = await plain(1600, 900, "#ff0000").png().toBuffer();
    const file = await plain(1600, 2700, "#0000ff")
      .composite([{ input: red, top: 900, left: 0 }])
      .withExif({ IFD0: { Artist: "Someone" }, IFD3: { GPSLatitudeRef: "N" } })
      .jpeg()
      .toBuffer();
    expect((await sharp(file).metadata()).exif).toBeDefined();
    for (const image of Object.values(await images(file))) {
      const meta = await sharp(image).metadata();
      expect([meta.exif, meta.xmp, meta.iptc]).toEqual([undefined, undefined, undefined]);
      const [r, , b] = await pixel(image, 5, 5);
      expect(r).toBeGreaterThan(200);
      expect(b).toBeLessThan(60);
    }
  });

  it("measures a photo as it is shown, once turned", async () => {
    // Stored lying down, shown standing up: 450 pixels wide.
    const turned = (width: number, height: number) =>
      plain(width, height).withMetadata({ orientation: 6 }).jpeg().toBuffer();
    expect(await processCoverImage(await turned(800, 450))).toEqual({ error: "image_too_small" });
    expect((await images(await turned(450, 800))).page.length).toBeGreaterThan(0);
  });

  it("puts see-through pictures on white", async () => {
    const file = await sharp({
      create: { width: 800, height: 450, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
    })
      .png()
      .toBuffer();
    const made = await images(file);
    expect(await pixel(made.page, 10, 10)).toEqual([255, 255, 255]);
    expect(await pixel(made.share, 10, 10)).toEqual([255, 255, 255]);
  });

  it("refuses what is not a usable picture", async () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="900" height="900"/>');
    const png = await plain(900, 600).png().toBuffer();
    const cases: Array<[string, Buffer, string]> = [
      ["text", Buffer.from("not an image"), "invalid_image"],
      ["empty", Buffer.alloc(0), "invalid_image"],
      ["svg", svg, "invalid_image"],
      ["gif", await plain(900, 600).gif().toBuffer(), "invalid_image"],
      ["cut file", png.subarray(0, png.length - 200), "invalid_image"],
      ["narrow", await plain(799, 900).png().toBuffer(), "image_too_small"],
      ["low", await plain(900, 449).png().toBuffer(), "image_too_small"],
      ["heavy", Buffer.alloc(COVER_MAX_BYTES + 1), "image_too_large"],
      // A light file that would fill the memory once open.
      ["bomb", await plain(12_000, 6_000).png().toBuffer(), "image_too_large"],
    ];
    for (const [name, file, error] of cases) {
      expect(await processCoverImage(file), name).toEqual({ error });
    }
  });
});
