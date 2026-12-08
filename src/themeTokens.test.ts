import { readdirSync, readFileSync } from "node:fs";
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

it("keeps component colours on semantic tokens (no raw Tailwind palette families)", () => {
  const offenders: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = `${dir}/${entry.name}`;
      if (entry.isDirectory()) walk(path);
      else if (/\.tsx$/.test(entry.name) && !/\.test\.tsx$/.test(entry.name)) {
        const text = readFileSync(path, "utf8");
        if (
          /\b(?:text|bg|border|ring)-(?:red|green|amber|yellow|emerald|blue|sky|indigo|purple|violet|orange|lime|cyan|pink|rose|fuchsia|teal)-\d/.test(
            text,
          )
        )
          offenders.push(path);
      }
    }
  };
  walk("src");
  expect(offenders).toEqual([]);
});
