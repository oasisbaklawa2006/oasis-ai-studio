// The browser side: read the files, render in a worker, write the finished images.
import type { Picture } from "./background";
import type { HeroAnswer, HeroJob } from "./heroWorker";

const MAX_PIXELS = 50_000_000;

export type HeroFile = { size: number; file: File };
export type HeroImages = { ok: true; files: HeroFile[] } | { ok: false; problem: string };

function canvasFor(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d", { colorSpace: "srgb", willReadFrequently: true });
  if (!context) throw new Error("This browser cannot process images.");
  return { canvas, context };
}

async function decode(file: Blob): Promise<Picture> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" }).catch(() => {
    throw new Error("That file could not be read as an image.");
  });
  const read = (): Picture => {
    const { width, height } = bitmap;
    if (width * height > MAX_PIXELS) throw new Error("Use a photo of at most 50 megapixels.");
    const { context } = canvasFor(width, height);
    context.drawImage(bitmap, 0, 0);
    return { width, height, data: context.getImageData(0, 0, width, height).data };
  };
  // The bitmap is released whether or not it could be read.
  return Promise.resolve()
    .then(read)
    .finally(() => {
      bitmap.close();
    });
}

async function encode(picture: Picture, type: string, quality?: number): Promise<Blob> {
  const { canvas, context } = canvasFor(picture.width, picture.height);
  const pixels = context.createImageData(picture.width, picture.height);
  pixels.data.set(picture.data);
  context.putImageData(pixels, 0, 0);
  const blob = await new Promise<Blob | null>((done) => {
    canvas.toBlob(done, type, quality);
  });
  if (!blob) throw new Error("The image could not be written.");
  return blob;
}

function render(job: HeroJob): Promise<HeroAnswer> {
  const worker = new Worker(new URL("./heroWorker.ts", import.meta.url), { type: "module" });
  return new Promise<HeroAnswer>((resolve, reject) => {
    worker.onmessage = (event: MessageEvent<HeroAnswer>) => {
      resolve(event.data);
    };
    worker.onerror = () => {
      reject(new Error("The image could not be made on this device."));
    };
    worker.postMessage(job);
  }).finally(() => {
    worker.terminate();
  });
}

/** WebP quality of each smaller copy. The master stays lossless. */
const COPY_QUALITY = new Map([
  [1600, 0.9],
  [800, 0.88],
  [400, 0.85],
]);

export async function makeHeroImage(photo: File, cutout: File | null): Promise<HeroImages> {
  try {
    const answer = await render({
      photo: await decode(photo),
      cutout: cutout ? await decode(cutout) : null,
    });
    if (answer.ok === false) return { ok: false, problem: answer.problem };
    const name = photo.name.replace(/\.[^.]*$/, "") || "product";
    const files: HeroFile[] = [];
    for (const picture of answer.pictures) {
      const size = picture.width;
      const quality = COPY_QUALITY.get(size);
      const blob = await encode(picture, quality ? "image/webp" : "image/png", quality);
      if (!quality) {
        // The saved master must hold exactly what was rendered.
        const saved = await decode(blob);
        if (saved.data.some((value, index) => value !== picture.data[index | 0])) {
          return {
            ok: false,
            problem: "This browser changed the colours while saving. Use Chrome.",
          };
        }
      }
      // Some browsers answer a WebP request with PNG.
      const extension = blob.type === "image/webp" ? "webp" : "png";
      files.push({
        size,
        file: new File([blob], `hero-${name}-${size}.${extension}`, { type: blob.type }),
      });
    }
    return { ok: true, files };
  } catch (error) {
    return {
      ok: false,
      problem: error instanceof Error ? error.message : "The image could not be made.",
    };
  }
}
