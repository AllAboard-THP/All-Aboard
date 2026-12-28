export type PixelCrop = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export type Pan = {
  x: number;
  y: number;
};

function createImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.addEventListener("load", () => resolve(image));
    image.addEventListener("error", () => reject(new Error("image_load_failed")));
    image.setAttribute("crossOrigin", "anonymous");
    image.src = url;
  });
}

/** Keeps a square viewport covered by the image, however far it is dragged. */
export function clampPan(
  imageWidth: number,
  imageHeight: number,
  pan: Pan,
  zoom: number,
  viewportSize: number,
): Pan {
  const scale =
    Math.max(viewportSize / imageWidth, viewportSize / imageHeight) * zoom;
  const clamp = (offset: number, imageSide: number) => {
    const max = Math.max(0, (imageSide * scale - viewportSize) / 2);
    return Math.min(max, Math.max(-max, offset));
  };
  return { x: clamp(pan.x, imageWidth), y: clamp(pan.y, imageHeight) };
}

/** Maps pan/zoom in a square viewport to source-image pixel coordinates. */
export function computePixelCrop(
  imageWidth: number,
  imageHeight: number,
  pan: Pan,
  zoom: number,
  viewportSize: number,
): PixelCrop {
  const baseScale = Math.max(
    viewportSize / imageWidth,
    viewportSize / imageHeight,
  );
  const scale = baseScale * zoom;
  const scaledWidth = imageWidth * scale;
  const scaledHeight = imageHeight * scale;
  const imageLeft = (viewportSize - scaledWidth) / 2 + pan.x;
  const imageTop = (viewportSize - scaledHeight) / 2 + pan.y;
  const srcX = (0 - imageLeft) / scale;
  const srcY = (0 - imageTop) / scale;
  const srcSize = viewportSize / scale;
  const x = Math.max(0, Math.min(srcX, imageWidth - srcSize));
  const y = Math.max(0, Math.min(srcY, imageHeight - srcSize));
  const size = Math.min(srcSize, imageWidth - x, imageHeight - y);

  return {
    x: Math.round(x),
    y: Math.round(y),
    width: Math.round(size),
    height: Math.round(size),
  };
}

/** Side of the cropped photo at most, in pixels: a phone photo stays light to send. */
const MAX_CROPPED_SIZE = 1024;

export async function getCroppedImageBlob(
  imageSrc: string,
  pixelCrop: PixelCrop,
  mimeType: string = "image/jpeg",
  quality = 0.92,
): Promise<Blob> {
  const image = await createImage(imageSrc);
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");

  if (!context) {
    throw new Error("canvas_unavailable");
  }

  const scale = Math.min(
    1,
    MAX_CROPPED_SIZE / Math.max(pixelCrop.width, pixelCrop.height),
  );
  canvas.width = Math.round(pixelCrop.width * scale);
  canvas.height = Math.round(pixelCrop.height * scale);

  context.drawImage(
    image,
    pixelCrop.x,
    pixelCrop.y,
    pixelCrop.width,
    pixelCrop.height,
    0,
    0,
    canvas.width,
    canvas.height,
  );

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error("blob_unavailable"));
          return;
        }
        resolve(blob);
      },
      mimeType,
      quality,
    );
  });
}
