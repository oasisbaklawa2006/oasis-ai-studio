import { describe, expect, it } from "vitest";
import type { Picture } from "./background";
import { MODEL_SIDE, makeCutout, toModelInput } from "./cutout";

function picture(width: number, height: number, inside: (x: number, y: number) => boolean) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      data.set(inside(x, y) ? [180, 110, 40, 255] : [235, 235, 235, 255], (y * width + x) * 4);
    }
  }
  return { width, height, data } as Picture;
}

/** A stand-in model that answers with the given shapes, in model coordinates. */
const answering = (inside: (x: number, y: number) => number) => () =>
  Promise.resolve(
    Float32Array.from({ length: MODEL_SIDE * MODEL_SIDE }, (_, index) =>
      inside(index % MODEL_SIDE, Math.floor(index / MODEL_SIDE)),
    ),
  );

const square = (x: number, y: number) => x >= 200 && x < 600 && y >= 200 && y < 600;
const alphaAt = (cutout: Picture, x: number, y: number) =>
  cutout.data[(y * cutout.width + x) * 4 + 3];

describe("automatic cut-out", () => {
  it("feeds the model three normalised 320 pixel planes", () => {
    const input = toModelInput(picture(800, 800, () => false));
    expect(input).toHaveLength(3 * MODEL_SIDE * MODEL_SIDE);
    expect(input[0]).toBeCloseTo((1 - 0.485) / 0.229, 3);
  });

  it("keeps the photo's colours and follows the product's edge closely", async () => {
    const photo = picture(800, 800, square);
    // The model sees the edge a few pixels too wide, as a low-resolution mask does.
    const found = await makeCutout(
      photo,
      answering((x, y) => (x >= 77 && x < 243 && y >= 77 && y < 243 ? 1 : 0)),
    );
    if (found.ok === false) throw new Error(found.problem);
    const { cutout } = found;
    expect([cutout.width, cutout.height]).toEqual([800, 800]);
    expect(Array.from(cutout.data.slice(0, 3))).toEqual(Array.from(photo.data.slice(0, 3)));
    expect(alphaAt(cutout, 400, 400)).toBe(255);
    expect(alphaAt(cutout, 205, 400)).toBeGreaterThan(200);
    expect(alphaAt(cutout, 195, 400)).toBeLessThan(60);
    expect(alphaAt(cutout, 0, 0)).toBe(0);
  });

  it("leaves the model's edge alone where the product is close to the backdrop's colour", async () => {
    const photo = picture(800, 800, () => false);
    for (let y = 200; y < 600; y += 1) {
      for (let x = 200; x < 600; x += 1) photo.data.set([239, 238, 233, 255], (y * 800 + x) * 4);
    }
    const found = await makeCutout(
      photo,
      answering((x, y) => (x >= 80 && x < 240 && y >= 80 && y < 240 ? 1 : 0)),
    );
    if (found.ok === false) throw new Error(found.problem);
    expect(alphaAt(found.cutout, 204, 400)).toBe(255);
    expect(alphaAt(found.cutout, 595, 400)).toBe(255);
  });

  it("drops a small separate object but keeps pieces of similar size", async () => {
    const pieces = (x: number, y: number) =>
      y >= 100 && y < 200 && ((x >= 30 && x < 130) || (x >= 170 && x < 270));
    const bowl = (x: number, y: number) => x >= 10 && x < 30 && y >= 10 && y < 30;
    const photo = picture(MODEL_SIDE, MODEL_SIDE, (x, y) => pieces(x, y) || bowl(x, y));
    const found = await makeCutout(
      photo,
      answering((x, y) => (pieces(x, y) || bowl(x, y) ? 1 : 0)),
    );
    if (found.ok === false) throw new Error(found.problem);
    expect(alphaAt(found.cutout, 80, 150)).toBe(255);
    expect(alphaAt(found.cutout, 220, 150)).toBe(255);
    expect(alphaAt(found.cutout, 20, 20)).toBe(0);
  });

  it("says so when the model finds no product", async () => {
    const found = await makeCutout(
      picture(400, 400, () => false),
      answering(() => 0.2),
    );
    expect(found).toEqual({
      ok: false,
      problem: "No product could be picked out of this photo. Use a plainer background.",
    });
  });
});
