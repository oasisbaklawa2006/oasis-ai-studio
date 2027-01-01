import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

const css = readFileSync("src/index.css", "utf8");
const tailwind = readFileSync("tailwind.config.ts", "utf8");

it("uses Inter at the approved weights in CSS and Tailwind", () => {
  expect(css).toContain("family=Inter:wght@100;400;500;600");
  expect(tailwind).toContain('sans: ["Inter"');
  expect(css).not.toMatch(/Libre Caslon|Hanken|Cormorant/);
  for (const weight of [
    "font-weight: 100",
    "font-weight: 400",
    "font-weight: 500",
    "font-weight: 600",
  ]) {
    expect(css).toContain(weight);
  }
  expect(css).toContain("text-transform: uppercase");
  expect(css).toContain("letter-spacing: 0.08em");
  expect(css).toContain("font-variant-numeric: tabular-nums");
});

it("defines every approved Quiet Arabian Luxury olive/earth token", () => {
  for (const color of [
    "#FAF8F5",
    "#FAF7F2",
    "#FFFFFF",
    "#FFFDF8",
    "#F4F3EE",
    "#FEFAE0",
    "#E9E4D8",
    "#EFECE4",
    "#231100",
    "#30241F",
    "#5C5346",
    "#C5A059",
    "#B99555",
    "#D4AF37",
    "#606C38",
    "#283618",
    "#DDA15E",
    "#BC6C25",
    "#E4DBCE",
    "#746D60",
    "#465441",
    "#DCE4D8",
    "#634715",
    "#F7EBD2",
    "#782D23",
    "#F5E9DF",
  ]) {
    expect(css.toUpperCase()).toContain(color);
  }
});

it("uses a 2px espresso focus ring with a 2px offset and no teal/pink themes", () => {
  expect(css).toContain("--focus-ring-width: 2px");
  expect(css).toContain("--focus-ring-offset: 2px");
  expect(css).toContain("--ring: var(--text-primary)");
  expect(css).not.toMatch(/184\s+60%\s+18%|#0a221c/i);
  expect(css).not.toMatch(/teal|pink|magenta|fuchsia/i);
});

const sources = import.meta.glob("/src/**/*.tsx", {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;

it("keeps component colours on semantic tokens (no raw Tailwind palette families)", () => {
  const rawPalette =
    /\b(?:text|bg|border|ring)-(?:red|green|amber|yellow|emerald|blue|sky|indigo|purple|violet|orange|lime|cyan|pink|rose|fuchsia|teal)-\d/;
  const offenders = Object.entries(sources)
    .filter(([path]) => !path.endsWith(".test.tsx"))
    .filter(([, text]) => rawPalette.test(text))
    .map(([path]) => path);
  expect(Object.keys(sources).length).toBeGreaterThan(50);
  expect(offenders).toEqual([]);
});

const hslToken = (name: string) => {
  const declaration = css.split("\n").find((line) => line.trim().startsWith(`--${name}:`));
  const match = declaration?.match(/:\s*([\d.]+)\s+([\d.]+)%\s+([\d.]+)%/);
  if (!match) throw new Error(`missing token --${name}`);
  return match.slice(1).map(Number) as [number, number, number];
};

const luminance = ([h, s, l]: [number, number, number]) => {
  const a = (s / 100) * Math.min(l / 100, 1 - l / 100);
  const channel = (n: number) => {
    const k = (n + h / 30) % 12;
    const c = l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(0) + 0.7152 * channel(8) + 0.0722 * channel(4);
};

it("has a gold for text that reads at 4.5:1 on every light surface", () => {
  for (const surface of [
    "canvas",
    "ivory",
    "porcelain",
    "parchment",
    "cornsilk",
    "neutral-surface",
    "hover-subtle",
  ]) {
    const ratio = (luminance(hslToken(surface)) + 0.05) / (luminance(hslToken("gold-text")) + 0.05);
    expect(ratio, surface).toBeGreaterThanOrEqual(4.5);
  }
});

it("never writes text in the decorative gold", () => {
  // `text-accent` may colour an icon (h-N w-N); words use `text-accent-text`.
  const offenders = Object.entries(sources)
    .filter(([path]) => !path.endsWith(".test.tsx") && !path.includes("/components/ui/"))
    .flatMap(([path, text]) =>
      text
        .split("\n")
        .filter((line) => /(?<![\w:-])text-accent(?![\w-])/.test(line))
        .filter((line) => !/\bh-\d+ w-\d+\b/.test(line))
        .map((line) => `${path}: ${line.trim()}`),
    );
  expect(offenders).toEqual([]);
});
