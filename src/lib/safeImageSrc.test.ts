import { describe, expect, it } from "vitest";
import { safeImageSrc } from "./safeImageSrc";

describe("safeImageSrc", () => {
  it("reconstructs and normalizes valid image sources", () => {
    expect(safeImageSrc(" HTTPS://CDN.EXAMPLE.COM/a.jpg ")).toBe("https://cdn.example.com/a.jpg");
    expect(safeImageSrc("/media/a.png")).toBe(new URL("/media/a.png", window.location.origin).href);
    expect(safeImageSrc("blob:https://x.test/1")).toBe("blob:https://x.test/1");
    expect(safeImageSrc("blob:null/1")).toBe("blob:null/1");
    expect(safeImageSrc("data:image/PNG;base64,AAAA")).toBe("data:image/png;base64,AAAA");
    expect(safeImageSrc("data:image/avif;base64,AAAA")).toBe("data:image/avif;base64,AAAA");
    expect(safeImageSrc("https://cdn.example.com/a%20b.jpg?token=a%2Bb&exp=123")).toBe(
      "https://cdn.example.com/a%20b.jpg?token=a%2Bb&exp=123",
    );
    expect(safeImageSrc("https://cdn.example.com/a b.jpg?name=red box")).toBe(
      "https://cdn.example.com/a%20b.jpg?name=red%20box",
    );
    expect(safeImageSrc("https://cdn.example.com/o'brien.jpg")).toBe(
      "https://cdn.example.com/o'brien.jpg",
    );
  });

  it("rejects unsafe schemes, malformed URLs and HTML delimiters", () => {
    for (const bad of [
      "javascript:alert(1)",
      "data:text/html;base64,AAAA",
      "data:image/svg+xml;base64,AAAA",
      "data:image/png;base64,AAAA<script>",
      "blob:javascript:alert(1)",
      "blob:https://x.test/<svg>",
      "//evil.test/x",
      "/\\evil.test/x",
      "https://",
      "https://[invalid",
      'https://x.test/a" onerror="alert(1)',
      "",
      null,
      undefined,
      "not a url",
    ]) {
      expect(safeImageSrc(bad)).toBeNull();
    }
  });
});
