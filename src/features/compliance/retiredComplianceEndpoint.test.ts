import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * WA-13: `generate-product-attributes` is retired in production (HTTP 410). No application source may call it,
 * and no source may fill GST/HSN/shelf-life/allergen/nutrition values from a local guess.
 */
const SRC = join(process.cwd(), "src");

function applicationSourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...applicationSourceFiles(full));
    else if (/\.(ts|tsx)$/.test(entry.name) && !/\.test\.(ts|tsx)$/.test(entry.name))
      out.push(full);
  }
  return out;
}

const files = applicationSourceFiles(SRC);

describe("retired compliance endpoint", () => {
  it("scans a meaningful number of application source files", () => {
    expect(files.length).toBeGreaterThan(100);
  });

  it("is never invoked by application source", () => {
    const callers = files.filter((file) => {
      const text = readFileSync(file, "utf8");
      return (
        /invoke\(\s*["'`]generate-product-attributes["'`]/.test(text) ||
        /functions\/v1\/generate-product-attributes/.test(text)
      );
    });
    expect(callers).toEqual([]);
  });

  it("has no local generator of default HSN/GST/shelf-life values", () => {
    const fabricators = files.filter((file) => {
      const text = readFileSync(file, "utf8");
      return /buildHeuristicComplianceSuggestions|resolveAiComplianceResponse/.test(text);
    });
    expect(fabricators).toEqual([]);
  });

  it("offers no AI compliance generation control in the compliance panel", () => {
    const panel = readFileSync(join(SRC, "features/compliance/ComplianceAiPanel.tsx"), "utf8");
    expect(panel).not.toMatch(/Generate AI compliance suggestions/);
    expect(panel).toMatch(/Manual entry required/);
  });
});
