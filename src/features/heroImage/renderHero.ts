// Hero image, standard OS-CIS-01-V3.1: the photo's own product pixels on the locked studio background.
// Nothing here draws or invents product content. The cut-out supplies the outline only.
import { type Picture, renderBackground, toLinear, toSrgb } from "./background";
import { type FloatPicture, resize } from "./resample";
import { SHADOW_TINT, shadowOpacity } from "./shadow";

export const MASTER_SIZE = 3000;

export type Box = { x: number; y: number; w: number; h: number };
export type HeroResult =
  | { ok: true; image: Picture; box: Box; scale: number }
  | { ok: false; problem: string };

/** Outline levels below this are haze left by cut-out tools. */
const HAZE = 8;
/** Average colour difference, out of 255, above which the cut-out is of another photo. */
const SAME_PHOTO = 10;

function boundsOf(picture: Picture, minimum: number): Box | null {
  const { width, height, data } = picture;
  let left = width;
  let top = height;
  let right = -1;
  let bottom = -1;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (data[(y * width + x) * 4 + 3] < minimum) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  }
  return right < 0 ? null : { x: left, y: top, w: right - left + 1, h: bottom - top + 1 };
}

function colourDifference(photo: Picture, cutout: Picture): number {
  let total = 0;
  let count = 0;
  for (let offset = 0; offset < photo.data.length; offset += 4) {
    if (cutout.data[offset + 3] !== 255) continue;
    for (let channel = 0; channel < 3; channel += 1) {
      total += Math.abs(photo.data[offset + channel] - cutout.data[offset + channel]);
    }
    count += 3;
  }
  return count === 0 ? 0 : total / count;
}

function findProblem(photo: Picture, cutout: Picture): string | null {
  if (photo.width !== cutout.width || photo.height !== cutout.height) {
    return `The cut-out must have the same pixel size as the photo (${photo.width} × ${photo.height}).`;
  }
  const bounds = boundsOf(cutout, 128);
  if (!bounds) return "The cut-out is empty.";
  let clear = false;
  for (let offset = 3; offset < cutout.data.length && !clear; offset += 4) {
    clear = cutout.data[offset | 0] < HAZE;
  }
  if (!clear)
    return "The cut-out still has its background. Upload a PNG with the background removed.";
  if (
    bounds.x === 0 ||
    bounds.y === 0 ||
    bounds.x + bounds.w === photo.width ||
    bounds.y + bounds.h === photo.height
  ) {
    return "The product touches the edge of the photo, so part of it may be cut off. Take the photo again.";
  }
  if (colourDifference(photo, cutout) > SAME_PHOTO) {
    return "This cut-out was not made from this photo.";
  }
  return null;
}

/** Share of the canvas that the product's width or height must fill. */
function target({ w, h }: Box) {
  if (w > h * 1.05) return { extent: w, share: 0.82 };
  if (h > w * 1.05) return { extent: h, share: 0.82 };
  return { extent: Math.max(w, h), share: 0.8 };
}

/** The photo's colours under the cut-out's outline, as premultiplied linear light. */
function extract(photo: Picture, cutout: Picture, area: Box): FloatPicture {
  const linear = Float32Array.from({ length: 256 }, (_, level) => toLinear(level));
  const data = new Float32Array(area.w * area.h * 4);
  for (let y = 0; y < area.h; y += 1) {
    for (let x = 0; x < area.w; x += 1) {
      const from = ((area.y + y) * photo.width + area.x + x) * 4;
      const level = cutout.data[from + 3];
      if (level < HAZE) continue;
      const alpha = level / 255;
      const to = (y * area.w + x) * 4;
      for (let channel = 0; channel < 3; channel += 1) {
        data[to + channel] = linear[photo.data[from + channel]] * alpha;
      }
      data[to + 3] = alpha;
    }
  }
  return { width: area.w, height: area.h, data };
}

function composite(background: Picture, product: FloatPicture, left: number, top: number): Picture {
  const size = background.width;
  const shade = shadowOpacity(product, left, top, size);
  const tint = SHADOW_TINT.map(toLinear);
  const { data } = background;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const inX = x - left;
      const inY = y - top;
      const from =
        inX >= 0 && inY >= 0 && inX < product.width && inY < product.height
          ? (inY * product.width + inX) * 4
          : -1;
      const alpha = from < 0 ? 0 : Math.min(1, Math.max(0, product.data[from + 3]));
      const shadow = shade[y * size + x];
      // Untouched background keeps its exact bytes.
      if (alpha === 0 && shadow === 0) continue;
      const offset = (y * size + x) * 4;
      for (let channel = 0; channel < 3; channel += 1) {
        const under = toLinear(data[offset + channel]) * (1 - shadow) + tint[channel | 0] * shadow;
        const over = alpha === 0 ? 0 : Math.min(alpha, Math.max(0, product.data[from + channel]));
        data[offset + channel] = toSrgb(over + under * (1 - alpha));
      }
    }
  }
  return background;
}

export function renderHero(
  photo: Picture,
  cutout: Picture,
  { size = MASTER_SIZE }: { size?: number } = {},
): HeroResult {
  const problem = findProblem(photo, cutout);
  if (problem) return { ok: false, problem };
  const bounds = boundsOf(cutout, 128) as Box;
  const area = boundsOf(cutout, HAZE) as Box;
  const { extent, share } = target(bounds);
  const wanted = Math.round(size * share);
  const scale = wanted / extent;
  // Enlarging would invent detail, so a small photo is refused.
  if (scale > 1) {
    return {
      ok: false,
      problem: `The product is too small in this photo: ${extent} pixels across, ${wanted} are needed. Use the original camera file or move closer.`,
    };
  }
  const product = resize(
    extract(photo, cutout, area),
    Math.round(area.w * scale),
    Math.round(area.h * scale),
  );
  const w = Math.round(bounds.w * scale);
  const h = Math.round(bounds.h * scale);
  const box = { x: Math.round((size - w) / 2), y: Math.round((size - h) / 2), w, h };
  const left = box.x - Math.round((bounds.x - area.x) * scale);
  const top = box.y - Math.round((bounds.y - area.y) * scale);
  return { ok: true, image: composite(renderBackground(size), product, left, top), box, scale };
}

/** A smaller copy of the finished master, so every app shows the same picture. */
export function downscale(master: Picture, size: number): Picture {
  const whole = { x: 0, y: 0, w: master.width, h: master.height };
  const opaque = resize(extract(master, master, whole), size, size);
  const data = new Uint8ClampedArray(size * size * 4);
  for (let offset = 0; offset < data.length; offset += 4) {
    for (let channel = 0; channel < 3; channel += 1) {
      data[offset + channel] = toSrgb(Math.min(1, Math.max(0, opaque.data[offset + channel])));
    }
    data[offset + 3] = 255;
  }
  return { width: size, height: size, data };
}
