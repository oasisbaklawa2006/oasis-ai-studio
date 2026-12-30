import { describe, expect, it } from "vitest";
import { backgroundColorAt, type Picture, renderBackground } from "./background";
import { downscale, renderHero } from "./renderHero";

type Box = { x: number; y: number; w: number; h: number };
const inside = (box: Box, x: number, y: number) =>
  x >= box.x && x < box.x + box.w && y >= box.y && y < box.y + box.h;

/** A photo with a patterned product on a grey table, and the matching cut-out. */
function fixture(width: number, height: number, box: Box) {
  const photo: Picture = { width, height, data: new Uint8ClampedArray(width * height * 4) };
  const cutout: Picture = { width, height, data: new Uint8ClampedArray(width * height * 4) };
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const offset = (y * width + x) * 4;
      const product = inside(box, x, y);
      const rgb = product ? [(x * 7) % 256, (y * 11) % 256, 40] : [128, 128, 128];
      photo.data.set([...rgb, 255], offset);
      cutout.data.set(product ? [...rgb, 255] : [0, 0, 0, 0], offset);
    }
  }
  return { photo, cutout };
}

const pixel = (image: Picture, x: number, y: number) =>
  Array.from(image.data.slice((y * image.width + x) * 4, (y * image.width + x) * 4 + 3));

function rendered(photo: Picture, cutout: Picture, size: number) {
  const result = renderHero(photo, cutout, { size });
  if (result.ok === false) throw new Error(result.problem);
  return result;
}

describe("renderHero", () => {
  it("places the photo's own pixels, unchanged, when no resizing is needed", () => {
    // A square product is framed at 80% of the canvas: 80 px of 100.
    const { photo, cutout } = fixture(120, 120, { x: 20, y: 20, w: 80, h: 80 });
    const { image, box } = rendered(photo, cutout, 100);
    expect(box).toEqual({ x: 10, y: 10, w: 80, h: 80 });
    for (let y = 0; y < 80; y += 1) {
      for (let x = 0; x < 80; x += 1) {
        expect(pixel(image, x + 10, y + 10)).toEqual(pixel(photo, x + 20, y + 20));
      }
    }
  });

  it("takes only the outline from the cut-out, never its colours", () => {
    const { photo, cutout } = fixture(120, 120, { x: 20, y: 20, w: 80, h: 80 });
    for (let offset = 0; offset < cutout.data.length; offset += 4) cutout.data[offset + 2] += 5;
    const { image } = rendered(photo, cutout, 100);
    expect(pixel(image, 50, 50)).toEqual(pixel(photo, 60, 60));
  });

  it("frames a wide product at 82% width and a tall one at 82% height, centred", () => {
    const wide = fixture(300, 200, { x: 30, y: 50, w: 200, h: 80 });
    expect(rendered(wide.photo, wide.cutout, 100).box).toEqual({ x: 9, y: 34, w: 82, h: 33 });
    const tall = fixture(200, 300, { x: 50, y: 30, w: 80, h: 200 });
    expect(rendered(tall.photo, tall.cutout, 100).box).toEqual({ x: 34, y: 9, w: 33, h: 82 });
  });

  it("leaves the background untouched away from the product and shades under it", () => {
    const { photo, cutout } = fixture(1200, 1200, { x: 200, y: 200, w: 800, h: 800 });
    const { image } = rendered(photo, cutout, 500);
    const background = (x: number, y: number) =>
      backgroundColorAt((x + 0.5) / 500, (y + 0.5) / 500);
    expect(pixel(image, 2, 2)).toEqual(background(2, 2));
    expect(pixel(image, 250, 20)).toEqual(background(250, 20));
    expect(pixel(image, 250, 452)[0]).toBeLessThan(background(250, 452)[0]);
  });

  it("shades under every separate piece, not only the front one", () => {
    const front = { x: 100, y: 800, w: 800, h: 300 };
    const rear = { x: 100, y: 100, w: 800, h: 300 };
    const { photo, cutout } = fixture(1100, 1200, front);
    const second = fixture(1100, 1200, rear);
    for (let offset = 0; offset < cutout.data.length; offset += 4) {
      if (second.cutout.data[offset + 3] === 0) continue;
      cutout.data.set(second.cutout.data.slice(offset, offset + 4), offset);
      photo.data.set(second.photo.data.slice(offset, offset + 4), offset);
    }
    const { image, box, scale } = rendered(photo, cutout, 500);
    const under = box.y + Math.round(rear.h * scale) + 1;
    expect(pixel(image, 250, under)[0]).toBeLessThan(
      backgroundColorAt(250.5 / 500, (under + 0.5) / 500)[0],
    );
  });

  it.each([
    [
      "is too small to fill the frame",
      () => fixture(120, 120, { x: 30, y: 30, w: 40, h: 40 }),
      /too small/,
    ],
    ["touches the photo's edge", () => fixture(120, 120, { x: 0, y: 20, w: 90, h: 90 }), /edge/],
    [
      "was not cut out",
      () => fixture(120, 120, { x: 0, y: 0, w: 120, h: 120 }),
      /background removed/,
    ],
    ["is missing", () => fixture(120, 120, { x: 0, y: 0, w: 0, h: 0 }), /empty/],
  ])("refuses a product that %s", (_case, make, problem) => {
    const { photo, cutout } = make();
    const result = renderHero(photo, cutout, { size: 100 });
    expect(result).toMatchObject({ ok: false, problem: expect.stringMatching(problem) });
  });

  it("refuses a cut-out of another size or of another photo", () => {
    const { photo, cutout } = fixture(120, 120, { x: 20, y: 20, w: 80, h: 80 });
    const smaller = fixture(100, 100, { x: 10, y: 10, w: 80, h: 80 }).cutout;
    expect(renderHero(photo, smaller, { size: 100 })).toMatchObject({
      ok: false,
      problem: expect.stringMatching(/same pixel size/),
    });
    cutout.data.set(cutout.data.map((value, index) => (index % 4 === 0 ? value ^ 128 : value)));
    expect(renderHero(photo, cutout, { size: 100 })).toMatchObject({
      ok: false,
      problem: expect.stringMatching(/not made from this photo/),
    });
  });
});

describe("downscale", () => {
  it("makes a smaller square copy of the master", () => {
    const { photo, cutout } = fixture(120, 120, { x: 20, y: 20, w: 80, h: 80 });
    const { image } = rendered(photo, cutout, 100);
    const small = downscale(image, 25);
    expect([small.width, small.height]).toEqual([25, 25]);
    expect(pixel(small, 0, 0)).toEqual(pixel(renderBackground(25), 0, 0));
    expect(small.data[3]).toBe(255);
  });
});
