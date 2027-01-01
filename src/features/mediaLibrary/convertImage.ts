/** Browser side: decode a photo, apply an edit, and write the light WebP copy. */
import { fitWithin, MAX_SIDE, type Rect, rotatedSize, type Size } from "./geometry";
import type { WebpAnswer } from "./webpWorker";

const MAX_PIXELS = 50_000_000;

export type ImageEdit = {
  quarterTurns?: number;
  /** In pixels of the rotated picture. */
  crop?: Rect;
  maxSide?: number;
};

export type ConvertedImage = Size & { blob: Blob };

function canvasFor({ width, height }: Size) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d", { colorSpace: "srgb", willReadFrequently: true });
  if (!context) throw new Error("This browser cannot process images.");
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  return { canvas, context };
}

export async function decodeImage(file: Blob): Promise<ImageBitmap> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" }).catch(() => {
    throw new Error("That file could not be read as an image.");
  });
  if (bitmap.width * bitmap.height > MAX_PIXELS) {
    bitmap.close();
    throw new Error("Use a photo of at most 50 megapixels.");
  }
  return bitmap;
}

/** Halves repeatedly before the last step, so large reductions stay sharp without shimmer. */
function draw(bitmap: ImageBitmap, edit: ImageEdit): ImageData {
  const turns = (((edit.quarterTurns ?? 0) % 4) + 4) % 4;
  const turned = rotatedSize(bitmap, turns);
  const base = canvasFor(turned);
  base.context.translate(turned.width / 2, turned.height / 2);
  base.context.rotate((turns * Math.PI) / 2);
  base.context.drawImage(bitmap, -bitmap.width / 2, -bitmap.height / 2);

  const crop = edit.crop ?? { x: 0, y: 0, ...turned };
  const target = fitWithin(crop, edit.maxSide ?? MAX_SIDE);
  let source: HTMLCanvasElement = base.canvas;
  let area: Rect = crop;
  while (area.width >= target.width * 2 && area.height >= target.height * 2) {
    const half = canvasFor({
      width: Math.round(area.width / 2),
      height: Math.round(area.height / 2),
    });
    half.context.drawImage(
      source,
      area.x,
      area.y,
      area.width,
      area.height,
      0,
      0,
      half.canvas.width,
      half.canvas.height,
    );
    source = half.canvas;
    area = { x: 0, y: 0, width: half.canvas.width, height: half.canvas.height };
  }
  const out = canvasFor(target);
  out.context.drawImage(
    source,
    area.x,
    area.y,
    area.width,
    area.height,
    0,
    0,
    target.width,
    target.height,
  );
  return out.context.getImageData(0, 0, target.width, target.height);
}

function encodeWebp(picture: ImageData, lossless: boolean): Promise<Blob> {
  const worker = new Worker(new URL("./webpWorker.ts", import.meta.url), { type: "module" });
  return new Promise<Blob>((resolve, reject) => {
    worker.onmessage = ({ data }: MessageEvent<WebpAnswer>) => {
      if (data.ok === false) reject(new Error(data.problem));
      else resolve(new Blob([data.bytes], { type: "image/webp" }));
    };
    worker.onerror = () => {
      reject(new Error("The photo could not be converted on this device."));
    };
    worker.postMessage({ picture, lossless });
  }).finally(() => {
    worker.terminate();
  });
}

/** True when any pixel is see-through, which marks logos and cut-out artwork. */
export function hasTransparency({ data }: Pick<ImageData, "data">): boolean {
  for (let index = 3; index < data.length; index += 4) {
    if (data[index | 0] < 255) return true;
  }
  return false;
}

export async function convertToWebp(
  file: Blob,
  options: ImageEdit & { lossless?: boolean } = {},
): Promise<ConvertedImage> {
  const bitmap = await decodeImage(file);
  let picture: ImageData;
  try {
    picture = draw(bitmap, options);
  } finally {
    bitmap.close();
  }
  const blob = await encodeWebp(picture, options.lossless === true || hasTransparency(picture));
  return { blob, width: picture.width, height: picture.height };
}
