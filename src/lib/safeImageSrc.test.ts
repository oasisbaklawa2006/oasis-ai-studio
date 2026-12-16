import { describe, expect, it } from "vitest";
import { safeImageSrc } from "./safeImageSrc";

describe("safeImageSrc", () => {
  it("accepts normal image URLs", () => {
    expect(safeImageSrc("https://cdn.example.com/a.jpg")).toBe("https://cdn.example.com/a.jpg");
    expect(safeImageSrc("/media/a.png")).toBe("/media/a.png");
    expect(safeImageSrc("blob:https://x.test/1")).toContain("blob:");
    expect(safeImageSrc("data:image/png;base64,AAAA")).toBe("data:image/png;base64,AAAA");
  });
  it("rejects script and non-image schemes", () => {
    for (const bad of [
      "javascript:alert(1)",
      "data:text/html;base64,AAAA",
      "data:image/svg+xml;base64,AAAA",
      "//evil.test/x",
      "",
      null,
      "not a url",
    ]) {
      expect(safeImageSrc(bad as string | null)).toBeNull();
    }
  });
});

describe("safeImageSrc — valid apostrophes", () => {
  it("keeps apostrophes in http(s) paths", () => {
    expect(safeImageSrc("https://cdn.example.com/o'brien.jpg")).toBe(
      "https://cdn.example.com/o'brien.jpg",
    );
  });
});
