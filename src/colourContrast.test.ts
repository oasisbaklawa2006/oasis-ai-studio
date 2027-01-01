import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync("src/index.css", "utf8");
// Every custom property in the stylesheet, by name.
const tokens = new Map(
  css.split("\n").flatMap((line): [string, string][] => {
    const [name = "", rest] = line.trim().split(": ");
    return name.startsWith("--") && rest ? [[name.slice(2), rest.split(";")[0] ?? ""]] : [];
  }),
);

function token(name: string): [number, number, number] {
  const value = tokens.get(name)?.trim();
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
    expect(readFileSync("tailwind.config.ts", "utf8")).toContain("hsl(var(--warning-foreground))");
    expect(ratio(token("warning-foreground"), token("warning"))).toBeGreaterThanOrEqual(4.5);
  });

  it("keeps every sidebar text colour at 4.5:1, including the active item", () => {
    const layout = readFileSync("src/components/AppLayout.tsx", "utf8");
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
