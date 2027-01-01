import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const auth = readFileSync("src/pages/Auth.tsx", "utf8");
const notFound = readFileSync("src/pages/NotFound.tsx", "utf8");
const builder = readFileSync("src/pages/CatalogueBuilder.tsx", "utf8");
const hasMain = (source: string) => source.includes("<main");

describe("page landmarks", () => {
  it("gives the pages outside the app frame a main", () => {
    expect([hasMain(auth), hasMain(notFound)]).toEqual([true, true]);
  });

  it("does not nest a second main inside the app frame", () => {
    expect(hasMain(builder)).toBe(false);
  });

  it("gives phones a sign-in heading, where the desktop panel is hidden", () => {
    expect(/<h1 className="[^"]*lg:hidden/.test(auth)).toBe(true);
  });
});
