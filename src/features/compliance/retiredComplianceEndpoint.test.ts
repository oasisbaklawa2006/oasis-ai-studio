import { describe, expect, it } from "vitest";

/**
 * WA-13: `generate-product-attributes` is retired in production (HTTP 410). No application source may call it,
 * and no source may fill GST/HSN/shelf-life/allergen/nutrition values from a local guess.
 *
 * Sources are loaded as raw strings by the bundler (no filesystem access), excluding test files.
 */
const sources = import.meta.glob<string>(["/src/**/*.ts", "/src/**/*.tsx", "!/src/**/*.test.*"], {
  query: "?raw",
  import: "default",
  eager: true,
});
const entries = Object.entries(sources);

describe("retired compliance endpoint", () => {
  it("scans a meaningful number of application source files", () => {
    expect(entries.length).toBeGreaterThan(100);
    expect(entries.some(([path]) => path.endsWith(".test.ts"))).toBe(false);
  });

  it("is never invoked by application source", () => {
    const callers = entries
      .filter(
        ([, text]) =>
          /invoke\(\s*["'`]generate-product-attributes["'`]/.test(text) ||
          /functions\/v1\/generate-product-attributes/.test(text),
      )
      .map(([path]) => path);
    expect(callers).toEqual([]);
  });

  it("has no local generator of default HSN/GST/shelf-life values", () => {
    const fabricators = entries
      .filter(([, text]) =>
        /buildHeuristicComplianceSuggestions|resolveAiComplianceResponse/.test(text),
      )
      .map(([path]) => path);
    expect(fabricators).toEqual([]);
  });

  it("offers no AI compliance generation control in the compliance panel", () => {
    const panel = sources["/src/features/compliance/ComplianceAiPanel.tsx"];
    expect(panel).toBeTypeOf("string");
    expect(panel).not.toMatch(/Generate AI compliance suggestions/);
    expect(panel).toMatch(/Manual entry required/);
  });
});
