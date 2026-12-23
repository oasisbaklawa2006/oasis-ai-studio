import { describe, expect, it } from "vitest";
import vercel from "../../vercel.json";

const rule = vercel.headers.find((entry) => entry.source === "/(.*)");
const header = (key: string) => rule?.headers.find((entry) => entry.key === key)?.value ?? "";
const directive = (name: string) =>
  header("Content-Security-Policy")
    .split("; ")
    .find((entry) => entry.startsWith(`${name} `)) ?? "";

describe("Vercel security headers", () => {
  it("applies the baseline headers to every path", () => {
    // Vercel already sends a two-year preload HSTS header; setting one here would replace it.
    expect(header("Strict-Transport-Security")).toBe("");
    expect(header("X-Content-Type-Options")).toBe("nosniff");
    expect(header("X-Frame-Options")).toBe("DENY");
    expect(header("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
  });
  it("runs scripts from this origin only", () => {
    expect(directive("script-src")).toBe("script-src 'self' 'wasm-unsafe-eval'");
    expect(directive("object-src")).toBe("object-src 'none'");
    expect(directive("frame-ancestors")).toBe("frame-ancestors 'none'");
  });
  it("keeps what Studio uses working: Supabase, label OCR, camera and voice capture", () => {
    // Catalogue PDFs fetch product photos from whatever https host an admin linked.
    expect(directive("connect-src").split(" ")).toContain("https:");
    expect(directive("connect-src")).toContain("wss://*.supabase.co");
    expect(directive("worker-src")).toContain("blob:");
    expect(header("Permissions-Policy")).toContain("camera=(self)");
    expect(header("Permissions-Policy")).toContain("microphone=(self)");
  });
});
