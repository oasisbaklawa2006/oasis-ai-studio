import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync("src/index.css", "utf8");

const sources = Object.entries(
  import.meta.glob("/src/**/*.{ts,tsx,css}", {
    query: "?raw",
    import: "default",
    eager: true,
  }) as Record<string, string>,
).filter(([file]) => !file.includes(".test."));

describe("type scale", () => {
  // P3-01: nothing on screen is set below 12px.
  it("uses no text class or style under 12px", () => {
    const tooSmall = sources.flatMap(([file, text]) =>
      [...text.matchAll(/(?:text-\[|font-size:\s*)([\d.]+)px/g)]
        .filter(([, size]) => Number(size) < 12)
        .map(([found]) => `${file}: ${found}`),
    );
    expect(tooSmall).toEqual([]);
  });

  // P3-02: digits line up in tables, counters and prices.
  it("sets tabular numerals for the whole app, including form controls and tables", () => {
    expect(css).toMatch(
      /body,\s*button,\s*input,\s*select,\s*textarea,\s*table\s*\{\s*font-variant-numeric: tabular-nums;/,
    );
  });
});
