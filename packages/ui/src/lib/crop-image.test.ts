import { afterEach, describe, expect, it, vi } from "vitest";

import { clampPan, computePixelCrop, getCroppedImageBlob } from "./crop-image";

const centred = { x: 0, y: 0 };

describe("computePixelCrop", () => {
  it("takes the centre square of the photo", () => {
    expect(computePixelCrop(4000, 3000, centred, 1, 320)).toEqual({
      x: 500,
      y: 0,
      width: 3000,
      height: 3000,
    });
  });

  it("stays inside the photo when it is dragged too far", () => {
    expect(computePixelCrop(4000, 3000, { x: 9999, y: 0 }, 2, 320)).toEqual({
      x: 0,
      y: 750,
      width: 1500,
      height: 1500,
    });
  });
});

describe("clampPan", () => {
  it("lets the photo move until its edge reaches the frame", () => {
    // 4000 x 3000 shown on 400 x 300, in a frame of 300.
    expect(clampPan(4000, 3000, { x: 20, y: 0 }, 1, 300)).toEqual({ x: 20, y: 0 });
    expect(clampPan(4000, 3000, { x: 999, y: 40 }, 1, 300)).toEqual({ x: 50, y: 0 });
    expect(clampPan(4000, 3000, { x: 0, y: -999 }, 2, 300)).toEqual({ x: 0, y: -150 });
  });
});

describe("getCroppedImageBlob", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it.each([
    [3000, 1024],
    [600, 600],
  ])("draws a crop of %i pixels on %i pixels", async (size, expected) => {
    vi.stubGlobal(
      "Image",
      class extends EventTarget {
        setAttribute() {}
        set src(_url: string) {
          queueMicrotask(() => this.dispatchEvent(new Event("load")));
        }
      },
    );
    const drawImage = vi.fn();
    const canvas = {
      width: 0,
      height: 0,
      getContext: () => ({ drawImage }),
      toBlob: (done: (blob: Blob) => void) => done(new Blob(["photo"])),
    };
    vi.spyOn(document, "createElement").mockReturnValue(canvas as never);

    const crop = { x: 10, y: 20, width: size, height: size };
    await getCroppedImageBlob("blob:photo", crop);

    expect(canvas).toMatchObject({ width: expected, height: expected });
    expect(drawImage.mock.calls[0]!.slice(1)).toEqual([
      10, 20, size, size, 0, 0, expected, expected,
    ]);
  });
});
