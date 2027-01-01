import { describe, expect, it } from "vitest";
import { hasTransparency } from "./convertImage";
import {
  centredCrop,
  covers,
  dragCrop,
  fitWithin,
  isInside,
  moveCrop,
  rotatedSize,
} from "./geometry";
import { heavyPhotos, REPLACE_LABEL } from "./heavyPhotos";
import { type Library, type LibraryAsset, libraryMissing, refusal } from "./library";
import { suggestProduct } from "./suggestProduct";

const size = { width: 4000, height: 3000 };

describe("crop and resize", () => {
  it("shrinks to the longest side and never enlarges", () => {
    expect(fitWithin(size)).toEqual({ width: 2400, height: 1800 });
    expect(fitWithin({ width: 300, height: 200 })).toEqual({ width: 300, height: 200 });
  });

  it("centres a shape and swaps sides on a quarter turn", () => {
    expect(centredCrop(size, 1)).toEqual({ x: 500, y: 0, width: 3000, height: 3000 });
    expect(rotatedSize(size, 1)).toEqual({ width: 3000, height: 4000 });
  });

  it("keeps a dragged shape inside the photo, in either direction", () => {
    expect(dragCrop(size, { x: 3000, y: 1000 }, { x: 9000, y: 9000 }, 1)).toEqual({
      x: 3000,
      y: 1000,
      width: 1000,
      height: 1000,
    });
    expect(dragCrop(size, { x: 500, y: 500 }, { x: -50, y: 100 }, null)).toEqual({
      x: 0,
      y: 100,
      width: 500,
      height: 400,
    });
  });

  it("cannot move a crop off the photo", () => {
    expect(moveCrop(size, { x: 0, y: 0, width: 1000, height: 1000 }, 9999, -5)).toEqual({
      x: 3000,
      y: 0,
      width: 1000,
      height: 1000,
    });
  });
});

const product = (id: string, product_name: string, sku: string, url = "") => ({
  id,
  product_name,
  name: null,
  sku,
  hero_image_url: url,
  image_url: null,
});

describe("dragging the crop box", () => {
  const box = { x: 10, y: 10, width: 100, height: 100 };
  it("knows a point on the box from one off it", () => {
    expect(isInside(box, { x: 60, y: 60 })).toBe(true);
    expect(isInside(box, { x: 5, y: 60 })).toBe(false);
  });
  it("does not move a box that is the whole picture", () => {
    expect(covers(box, { width: 100, height: 100 })).toBe(true);
    expect(covers(box, { width: 300, height: 100 })).toBe(false);
  });
});

describe("sizes held on getters", () => {
  it("survives a rotation, as an ImageBitmap's size must", () => {
    class Bitmap {
      get width() {
        return 40;
      }
      get height() {
        return 30;
      }
    }
    expect({ ...rotatedSize(new Bitmap(), 0) }).toEqual({ width: 40, height: 30 });
  });
});

describe("product suggestion", () => {
  const products = [
    product("1", "Pistachio Baklawa", "BKL-001"),
    product("2", "Baklawa", "BKL-002"),
    product("3", "Cashew Fingers", "FNG-009"),
  ];

  it("matches the code, then the longest name, and otherwise says nothing", () => {
    expect(suggestProduct("bkl 002 front", products)).toBe("2");
    expect(suggestProduct("Pistachio baklawa tray", products)).toBe("1");
    expect(suggestProduct("IMG_4471", products)).toBeNull();
    expect(suggestProduct("bkl-001 and bkl-002", products)).toBeNull();
  });
});

describe("library rules", () => {
  it("accepts photos and MP4 only", () => {
    expect(refusal(new File(["x"], "a.jpg", { type: "image/jpeg" }))).toBeNull();
    expect(refusal(new File(["x"], "a.webm", { type: "video/webm" }))).toMatch(/not a JPG/);
    expect(refusal(new File([], "a.png", { type: "image/png" }))).toMatch(/empty/);
  });

  it("treats see-through pixels as artwork", () => {
    expect(hasTransparency({ data: new Uint8ClampedArray([1, 2, 3, 255]) })).toBe(false);
    expect(hasTransparency({ data: new Uint8ClampedArray([1, 2, 3, 0]) })).toBe(true);
  });

  it("knows a database without the library from other errors", () => {
    expect(libraryMissing({ code: "PGRST205" })).toBe(true);
    expect(libraryMissing({ code: "42501", message: "permission denied" })).toBe(false);
  });

  it("offers only PNG and JPEG main photos that are not brought in yet", () => {
    const products = [
      product("1", "One", "A1", "https://x.test/a.png"),
      product("2", "Two", "A2", "https://x.test/b.webp"),
      product("3", "Three", "A3", "https://x.test/c.JPG?v=1"),
    ];
    const library: Library = {
      folders: [],
      uses: [],
      assets: [{ title: "A3 Three", labels: [REPLACE_LABEL] } as LibraryAsset],
    };
    expect(heavyPhotos(products, library).map(({ id }) => id)).toEqual(["1"]);
  });
});
