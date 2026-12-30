import { describe, expect, it } from "vitest";
import { backgroundColorAt, renderBackground } from "./background";

// BG-CIS-01: centre (0.45, 0.42), radius 0.70, stops #FAF8F3 at 0, #F5F1E8 at 0.55, #E8DECB at 1.
describe("BG-CIS-01 background", () => {
  it("is exact at the three stops", () => {
    expect(backgroundColorAt(0.45, 0.42)).toEqual([250, 248, 243]);
    expect(backgroundColorAt(0.45 + 0.55 * 0.7, 0.42)).toEqual([245, 241, 232]);
    expect(backgroundColorAt(0.45 + 0.7, 0.42)).toEqual([232, 222, 203]);
  });

  it("holds the outer colour beyond the radius", () => {
    expect(backgroundColorAt(1, 1)).toEqual([232, 222, 203]);
  });

  it("renders an opaque square sampled at pixel centres", () => {
    const image = renderBackground(100);
    expect([image.width, image.height, image.data.length]).toEqual([100, 100, 40_000]);
    const at = (x: number, y: number) =>
      Array.from(image.data.slice((y * 100 + x) * 4, (y * 100 + x) * 4 + 4));
    expect(at(99, 99)).toEqual([232, 222, 203, 255]);
    expect(at(10, 20)).toEqual([...backgroundColorAt(0.105, 0.205), 255]);
  });
});
