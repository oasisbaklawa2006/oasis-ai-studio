// Finds the product's outline in a photo. The model only says which pixels belong to the product;
// every colour in the cut-out is the photo's own.
import type { Picture } from "./background";

/** Width and height the model reads and answers at. */
export const MODEL_SIDE = 320;

export type Segment = (input: Float32Array) => Promise<Float32Array>;
export type CutoutResult = { ok: true; cutout: Picture } | { ok: false; problem: string };

/** Separate parts smaller than this share of the largest are props or specks. */
const SMALL_PART = 0.15;
/** Long side at which the edge is matched to the photo. */
const EDGE_SIDE = 1280;
/** Colour difference (0 to 1 per channel) under which product and backdrop are not told apart. */
const LOW_CONTRAST = 0.15;
const MEAN = [0.485, 0.456, 0.406];
const SPREAD = [0.229, 0.224, 0.225];

type Plane = { width: number; height: number; values: Float32Array };

/** Area average of one value per source pixel, on a smaller or equal grid. */
function shrink(
  picture: Picture,
  width: number,
  height: number,
  read: (o: number) => number,
): Plane {
  const sums = new Float64Array(width * height);
  const counts = new Uint32Array(width * height);
  for (let y = 0; y < picture.height; y += 1) {
    const row = Math.floor((y * height) / picture.height) * width;
    for (let x = 0; x < picture.width; x += 1) {
      const to = row + Math.floor((x * width) / picture.width);
      sums[to | 0] += read((y * picture.width + x) * 4);
      counts[to | 0] += 1;
    }
  }
  const values = Float32Array.from(sums, (sum, index) => sum / Math.max(1, counts[index | 0]));
  return { width, height, values };
}

/** Bilinear value of a plane at a point of the unit square. */
function sample({ width, height, values }: Plane, u: number, v: number): number {
  const x = Math.min(width - 1, Math.max(0, u * width - 0.5));
  const y = Math.min(height - 1, Math.max(0, v * height - 0.5));
  const left = Math.floor(x);
  const top = Math.floor(y);
  const right = Math.min(width - 1, left + 1);
  const bottom = Math.min(height - 1, top + 1);
  const upper =
    values[top * width + left] * (1 - (x - left)) + values[top * width + right] * (x - left);
  const lower =
    values[bottom * width + left] * (1 - (x - left)) + values[bottom * width + right] * (x - left);
  return upper * (1 - (y - top)) + lower * (y - top);
}

export function toModelInput(photo: Picture): Float32Array {
  const planes = [0, 1, 2].map((channel) =>
    shrinkOrStretch(photo, (offset) => photo.data[offset + channel]),
  );
  let peak = 1e-6;
  for (const plane of planes) for (const value of plane) peak = Math.max(peak, value);
  const input = new Float32Array(3 * MODEL_SIDE * MODEL_SIDE);
  planes.forEach((plane, channel) => {
    const start = channel * MODEL_SIDE * MODEL_SIDE;
    plane.forEach((value, index) => {
      input[start + index] = (value / peak - MEAN[channel | 0]) / SPREAD[channel | 0];
    });
  });
  return input;
}

function shrinkOrStretch(photo: Picture, read: (offset: number) => number): Float32Array {
  const width = Math.min(MODEL_SIDE, photo.width);
  const height = Math.min(MODEL_SIDE, photo.height);
  const small = shrink(photo, width, height, read);
  if (width === MODEL_SIDE && height === MODEL_SIDE) return small.values;
  return Float32Array.from({ length: MODEL_SIDE * MODEL_SIDE }, (_, index) =>
    sample(
      small,
      ((index % MODEL_SIDE) + 0.5) / MODEL_SIDE,
      (Math.floor(index / MODEL_SIDE) + 0.5) / MODEL_SIDE,
    ),
  );
}

/** Labels the connected parts of the mask and returns each part's size. */
function parts(mask: Float32Array) {
  const labels = new Int32Array(mask.length);
  const sizes = [0];
  const queue = new Int32Array(mask.length);
  for (let start = 0; start < mask.length; start += 1) {
    if (mask[start | 0] < 0.5 || labels[start | 0]) continue;
    const label = sizes.length;
    let head = 0;
    let tail = 0;
    queue[tail++] = start;
    labels[start | 0] = label;
    while (head < tail) {
      const at = queue[head++];
      const x = at % MODEL_SIDE;
      for (const next of [
        x > 0 ? at - 1 : -1,
        x < MODEL_SIDE - 1 ? at + 1 : -1,
        at - MODEL_SIDE,
        at + MODEL_SIDE,
      ]) {
        if (next < 0 || next >= mask.length || labels[next | 0] || mask[next | 0] < 0.5) continue;
        labels[next | 0] = label;
        queue[tail++] = next;
      }
    }
    sizes.push(tail);
  }
  return { labels, sizes };
}

/** Removes small separate parts and faint haze away from the parts kept. */
function keepMainParts(mask: Float32Array): Float32Array {
  const { labels, sizes } = parts(mask);
  const smallest = Math.max(...sizes) * SMALL_PART;
  const near = new Uint8Array(mask.length);
  const reach = 3;
  for (let at = 0; at < mask.length; at += 1) {
    if (!labels[at | 0] || sizes[labels[at | 0]] < smallest) continue;
    const x = at % MODEL_SIDE;
    const y = Math.floor(at / MODEL_SIDE);
    for (let j = Math.max(0, y - reach); j <= Math.min(MODEL_SIDE - 1, y + reach); j += 1) {
      for (let i = Math.max(0, x - reach); i <= Math.min(MODEL_SIDE - 1, x + reach); i += 1) {
        near[j * MODEL_SIDE + i] = 1;
      }
    }
  }
  return mask.map((value, index) => (near[index | 0] ? value : 0));
}

/** Average over a square window, edges clamped. */
function boxMean({ width, height, values }: Plane, radius: number): Plane {
  const sums = new Float64Array((width + 1) * (height + 1));
  for (let y = 0; y < height; y += 1) {
    let row = 0;
    for (let x = 0; x < width; x += 1) {
      row += values[y * width + x];
      sums[(y + 1) * (width + 1) + x + 1] = sums[y * (width + 1) + x + 1] + row;
    }
  }
  const out = new Float32Array(values.length);
  for (let y = 0; y < height; y += 1) {
    const top = Math.max(0, y - radius);
    const bottom = Math.min(height, y + radius + 1);
    for (let x = 0; x < width; x += 1) {
      const left = Math.max(0, x - radius);
      const right = Math.min(width, x + radius + 1);
      const total =
        sums[bottom * (width + 1) + right] -
        sums[top * (width + 1) + right] -
        sums[bottom * (width + 1) + left] +
        sums[top * (width + 1) + left];
      out[y * width + x] = total / ((right - left) * (bottom - top));
    }
  }
  return { width, height, values: out };
}

/** Each channel of the photo, 0 to 1, on the grid the edge is worked at. */
function channels(photo: Picture, width: number, height: number): Plane[] {
  return [0, 1, 2].map((channel) =>
    shrink(photo, width, height, (offset) => photo.data[offset + channel] / 255),
  );
}

/** The average colour of the chosen pixels around each point, where there are any. */
function colourAround(colour: Plane[], chosen: Plane, radius: number) {
  const share = boxMean(chosen, radius);
  const means = colour.map((plane) =>
    boxMean({ ...plane, values: plane.values.map((v, i) => v * chosen.values[i | 0]) }, radius),
  );
  return (at: number): number[] | null =>
    share.values[at | 0] > 1e-4 ? means.map((m) => m.values[at | 0] / share.values[at | 0]) : null;
}

const distance = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/**
 * The model's edge is coarse and tends to carry a rim of backdrop. Backdrop-coloured pixels that
 * can be reached from outside are removed. Where product and backdrop are close in colour the
 * model's answer stands, so a pale product is not eaten into.
 */
function refine(photo: Picture, mask: Plane): Plane {
  const scale = Math.min(1, EDGE_SIDE / Math.max(photo.width, photo.height));
  const width = Math.max(1, Math.round(photo.width * scale));
  const height = Math.max(1, Math.round(photo.height * scale));
  const size = width * height;
  const coarse: Plane = {
    width,
    height,
    values: Float32Array.from({ length: size }, (_, index) =>
      sample(mask, ((index % width) + 0.5) / width, (Math.floor(index / width) + 0.5) / height),
    ),
  };
  // Four model pixels, which is as far out as the coarse edge is trusted to be.
  const radius = Math.max(2, Math.round((4 * Math.max(width, height)) / MODEL_SIDE));
  const around = boxMean(coarse, radius);
  const region = (test: (value: number) => boolean): Plane => ({
    width,
    height,
    values: Float32Array.from(around.values, (value) => (test(value) ? 1 : 0)),
  });
  const colour = channels(photo, width, height);
  const backdrop = colourAround(
    colour,
    region((v) => v < 0.02),
    2 * radius,
  );
  const product = colourAround(
    colour,
    region((v) => v > 0.98),
    2 * radius,
  );
  const likeBackdrop = (at: number) => {
    const behind = backdrop(at);
    if (!behind) return false;
    const here = colour.map((plane) => plane.values[at | 0]);
    const inside = product(at);
    if (!inside) return distance(here, behind) < 0.05;
    const contrast = distance(inside, behind);
    return contrast > LOW_CONTRAST && distance(here, behind) < Math.min(0.12, 0.35 * contrast);
  };

  const outside = new Uint8Array(size);
  const queue = new Int32Array(size);
  let tail = 0;
  for (let at = 0; at < size; at += 1) {
    if (around.values[at | 0] < 0.02) {
      outside[at | 0] = 1;
      queue[tail++] = at;
    }
  }
  for (let head = 0; head < tail; head += 1) {
    const at = queue[head | 0];
    const x = at % width;
    for (const next of [x > 0 ? at - 1 : -1, x < width - 1 ? at + 1 : -1, at - width, at + width]) {
      if (next < 0 || next >= size || outside[next | 0] || !likeBackdrop(next)) continue;
      outside[next | 0] = 1;
      queue[tail++] = next;
    }
  }

  const values = Float32Array.from(coarse.values, (value, at) => {
    if (outside[at | 0]) return 0;
    const edge = around.values[at | 0] <= 0.98;
    return edge && value >= 0.5 ? 1 : value;
  });
  // One pixel of softening, so the contour is not jagged.
  return boxMean({ width, height, values }, 1);
}

export async function makeCutout(photo: Picture, segment: Segment): Promise<CutoutResult> {
  const raw = await segment(toModelInput(photo));
  if (!raw.some((value) => value > 0.6)) {
    return {
      ok: false,
      problem: "No product could be picked out of this photo. Use a plainer background.",
    };
  }
  const mask = { width: MODEL_SIDE, height: MODEL_SIDE, values: keepMainParts(raw) };
  const alpha = refine(photo, mask);
  const data = new Uint8ClampedArray(photo.data);
  for (let y = 0; y < photo.height; y += 1) {
    const v = (y + 0.5) / photo.height;
    for (let x = 0; x < photo.width; x += 1) {
      const value = sample(alpha, (x + 0.5) / photo.width, v);
      data[(y * photo.width + x) * 4 + 3] = Math.round(Math.min(1, Math.max(0, value)) * 255);
    }
  }
  return { ok: true, cutout: { width: photo.width, height: photo.height, data } };
}
