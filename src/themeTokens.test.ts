import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

it("uses the Quiet Arabian Luxury theme in CSS and Tailwind", () => {
  const css = readFileSync("src/index.css", "utf8");
  const tailwind = readFileSync("tailwind.config.ts", "utf8");
  for (const font of ["Libre Caslon Text", "Hanken Grotesk"]) {
    expect(css).toContain(font);
    expect(tailwind).toContain(font);
  }
  for (const color of [
    "#FAF8F5",
    "#FFFDF8",
    "#C5A059",
    "#B99555",
    "#D4AF37",
    "#231100",
    "#30241F",
  ]) {
    expect(css).toContain(color);
  }
  expect(css).not.toMatch(/184\s+60%\s+18%|#0a221c/i);
});
