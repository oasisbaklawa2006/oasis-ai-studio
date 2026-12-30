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

/** The lowest band of each column of the outline, ignoring parts that hang well above the base. */
function footprint(product: FloatPicture, left: number, top: number, size: number): Mask {
  const { width, height, data } = product;
  const lowest = Array.from({ length: width }, (_, x) => {
    for (let y = height - 1; y >= 0; y -= 1) if (data[(y * width + x) * 4 + 3] >= 0.5) return y;
    return -1;
  });
  const base = lowest.reduce((a, b) => Math.max(a, b), 0);
  const band = Math.max(1, Math.round(BAND * size));
  const mask = new Float32Array(width * height);
  lowest.forEach((low, x) => {
    if (low < 0 || base - low > height * 0.25) return;
    for (let y = Math.max(0, low - band + 1); y <= low; y += 1) {
      mask[y * width + x] = data[(y * width + x) * 4 + 3];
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
          data[at] += (value * kernel[k]) / total;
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
        opacity[at] = Math.min(CAP, opacity[at] + soft.data[y * soft.w + x] * layer.opacity);
      }
    }
  }
  return opacity;
}
