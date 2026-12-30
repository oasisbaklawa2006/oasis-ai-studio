// SH-CIS-01: a tight contact shadow plus a softer one falling rear-right, only ever under the product.
// The standard asks for a footprint drawn and checked by a person. Until that exists, the footprint is taken from the
// lowest edge of the outline, so the reviewer has to look at the shadow.
import type { FloatPicture } from "./resample";

export const SHADOW_TINT = [0x30, 0x27, 0x1f] as const;
const CONTACT = { sigma: 0.004, opacity: 0.16, dx: 0, dy: 0 };
const DIRECTIONAL = { sigma: 0.018, opacity: 0.09, dx: 0.025, dy: -0.015 };
const CAP = 0.23;
const BAND = 0.03;

type Mask = { x: number; y: number; w: number; h: number; data: Float32Array };

/** Calls `found` with the pixels of each separate piece of the outline. */
function eachPiece({ width, height, data }: FloatPicture, found: (pixels: number[]) => void) {
  const seen = new Uint8Array(width * height);
  const solid = (at: number) => seen[at | 0] === 0 && data[at * 4 + 3] >= 0.5;
  for (let start = 0; start < seen.length; start += 1) {
    if (!solid(start)) continue;
    seen[start | 0] = 1;
    const pixels = [start];
    for (let next = 0; next < pixels.length; next += 1) {
      const at = pixels[next | 0];
      const x = at % width;
      for (const near of [
        x > 0 ? at - 1 : -1,
        x < width - 1 ? at + 1 : -1,
        at - width,
        at + width,
      ]) {
        if (near < 0 || near >= seen.length || !solid(near)) continue;
        seen[near | 0] = 1;
        pixels.push(near);
      }
    }
    found(pixels);
  }
}

/**
 * The lowest band of each column of every piece, ignoring parts that hang well above that piece's base.
 */
function footprint(product: FloatPicture, left: number, top: number, size: number): Mask {
  const { width, height, data } = product;
  const band = Math.max(1, Math.round(BAND * size));
  const mask = new Float32Array(width * height);
  eachPiece(product, (pixels) => {
    const lowest = new Map<number, number>();
    let first = height;
    let base = 0;
    for (const at of pixels) {
      const x = at % width;
      const y = (at - x) / width;
      lowest.set(x, Math.max(y, lowest.get(x) ?? 0));
      first = Math.min(first, y);
      base = Math.max(base, y);
    }
    for (const [x, low] of lowest) {
      if (base - low > (base - first + 1) * 0.25) continue;
      for (let y = Math.max(0, low - band + 1); y <= low; y += 1) {
        mask[y * width + x] = data[(y * width + x) * 4 + 3];
      }
    }
  });
  return { x: left, y: top, w: width, h: height, data: mask };
}

function blur(mask: Mask, sigma: number): Mask {
  const radius = Math.max(1, Math.ceil(3 * sigma));
  const kernel = Array.from({ length: radius * 2 + 1 }, (_, i) =>
    Math.exp(-((i - radius) ** 2) / (2 * sigma * sigma)),
  );
  const total = kernel.reduce((a, b) => a + b, 0);
  const pass = (from: Mask, horizontal: boolean): Mask => {
    const w = from.w + (horizontal ? radius * 2 : 0);
    const h = from.h + (horizontal ? 0 : radius * 2);
    const data = new Float32Array(w * h);
    for (let y = 0; y < from.h; y += 1) {
      for (let x = 0; x < from.w; x += 1) {
        const value = from.data[y * from.w + x];
        if (value === 0) continue;
        for (let k = 0; k < kernel.length; k += 1) {
          const at = horizontal ? y * w + x + k : (y + k) * w + x;
          data[at | 0] += (value * kernel[k | 0]) / total;
        }
      }
    }
    return {
      x: from.x - (horizontal ? radius : 0),
      y: from.y - (horizontal ? 0 : radius),
      w,
      h,
      data,
    };
  };
  return pass(pass(mask, true), false);
}

/** Shadow opacity for every pixel of a `size` square canvas. */
export function shadowOpacity(product: FloatPicture, left: number, top: number, size: number) {
  const base = footprint(product, left, top, size);
  const opacity = new Float32Array(size * size);
  for (const layer of [CONTACT, DIRECTIONAL]) {
    const soft = blur(base, layer.sigma * size);
    const shiftX = Math.round(layer.dx * size);
    const shiftY = Math.round(layer.dy * size);
    for (let y = 0; y < soft.h; y += 1) {
      const row = soft.y + y + shiftY;
      if (row < 0 || row >= size) continue;
      for (let x = 0; x < soft.w; x += 1) {
        const column = soft.x + x + shiftX;
        if (column < 0 || column >= size) continue;
        const at = row * size + column;
        const added = soft.data[y * soft.w + x] * layer.opacity;
        opacity[at | 0] = Math.min(CAP, opacity[at | 0] + added);
      }
    }
  }
  return opacity;
}
