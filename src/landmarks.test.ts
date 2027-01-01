import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(resolve(process.cwd(), "src", path), "utf8");

describe("page landmarks", () => {
  it.each(["pages/Auth.tsx", "pages/NotFound.tsx"])(
    "%s, outside the app frame, has a main",
    (path) => {
      expect(read(path)).toContain("<main");
    },
  );

  it("does not nest a second main inside the app frame", () => {
    expect(read("pages/CatalogueBuilder.tsx")).not.toContain("<main");
  });

  it("gives phones a sign-in heading, where the desktop panel is hidden", () => {
    expect(read("pages/Auth.tsx")).toMatch(/<h1 className="[^"]*lg:hidden/);
  });
});
