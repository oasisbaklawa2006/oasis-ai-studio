import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");
const css = read("src/index.css");

function token(name: string): [number, number, number] {
  const value = new RegExp(`--${name}:\\s*([^;]+);`).exec(css)?.[1]?.trim();
  if (!value) throw new Error(`no token --${name}`);
  const alias = /^var\(--([\w-]+)\)$/.exec(value);
  if (alias?.[1]) return token(alias[1]);
  const [h = 0, s = 0, l = 0] = value.split(/\s+/).map((part) => Number.parseFloat(part));
  const a = (s / 100) * Math.min(l / 100, 1 - l / 100);
  const channel = (n: number) => {
    const k = (n + h / 30) % 12;
    return l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return [channel(0), channel(8), channel(4)];
}

const luminance = (rgb: number[]) => {
  const [r = 0, g = 0, b = 0] = rgb.map((c) =>
    c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4,
  );
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

function ratio(text: number[], ground: number[], alpha = 1) {
  const mixed = text.map((c, i) => c * alpha + (ground.at(i) ?? 0) * (1 - alpha));
  const [hi = 0, lo = 0] = [luminance(mixed), luminance(ground)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe("text contrast", () => {
  it("has a readable text colour for solid warning badges", () => {
    expect(read("tailwind.config.ts")).toContain("hsl(var(--warning-foreground))");
    expect(ratio(token("warning-foreground"), token("warning"))).toBeGreaterThanOrEqual(4.5);
  });

  it("keeps every sidebar text colour at 4.5:1, including the active item", () => {
    const layout = read("src/components/AppLayout.tsx");
    const alphas = [...layout.matchAll(/text-sidebar-foreground\/(\d+)/g)].map(
      (m) => Number(m[1]) / 100,
    );
    for (const ground of ["sidebar-background", "sidebar-accent"])
      for (const alpha of alphas)
        expect(ratio(token("sidebar-foreground"), token(ground), alpha)).toBeGreaterThanOrEqual(
          4.5,
        );
    expect(layout).not.toMatch(/bg-sidebar-accent text-sidebar-primary[ "]/);
  });
});
