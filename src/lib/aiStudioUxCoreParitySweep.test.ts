import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { HERO_STUDIO_CAPTURE_CONTRACT } from "@/features/mediaReadiness/heroStudioCaptureContract";
import {
  buildPaVisualSopCentralExport,
  PA_VISUAL_SOP_SLOT_KEYS,
} from "@/features/paVisualSop/paVisualSopBridge";
import { CORE_272_SCOPED_ACCESS_PERMISSION_EVIDENCE } from "@/features/studioAccess/core272ScopedAccessFixture";
import { STUDIO_PERMISSIONS } from "@/features/studioAccess/studioAccessContract";

const root = join(__dirname, "..", "..");
const read = (rel: string) => readFileSync(join(root, rel), "utf8");
const cssWithoutComments = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, "");

describe("AI Studio UX / design-system / Core parity sweep", () => {
  it("keeps Quiet Arabian Luxury palette and Inter tabular numerals in theme CSS", () => {
    const css = cssWithoutComments(read("src/index.css"));
    const expectedHsl: Record<string, string> = {
      "--canvas": "36.0000 33.3333% 97.0588%",
      "--ivory": "40.0000 42.8571% 96.4706%",
      "--porcelain": "0 0% 100%",
      "--text-primary": "29.1429 100.0000% 6.8627%",
      "--gold-champagne": "39.4444 48.2143% 56.0784%",
    };
    const declarations = Array.from(
      css.matchAll(/(?:^|[;{])\s*(--[\w-]+)\s*:\s*([^;{}]+)(?=;)/gm),
      ([, property, value]) => [property, value.trim()],
    );
    for (const [prop, hsl] of Object.entries(expectedHsl)) {
      expect(declarations).toContainEqual([prop, hsl]);
    }
    expect(css).toContain("font-variant-numeric: tabular-nums");
    expect(css).toContain("product-edit-step-fade");
    expect(css).not.toMatch(/pink|magenta|fuchsia/i);
  });

  it("wires progressive product editor steps and P&A visual SOP panel", () => {
    const productEdit = read("src/pages/ProductEdit.tsx");
    expect(productEdit).toContain("product-edit-step-panel");
    expect(productEdit).toContain("validateProductEditStep");
    expect(productEdit).toContain("PaVisualSopPanel");
    expect(productEdit).toContain("HERO_STUDIO_CAPTURE_CONTRACT");
  });

  it("aligns Studio permission catalog with Core #272 scoped access migration", () => {
    const evidence = CORE_272_SCOPED_ACCESS_PERMISSION_EVIDENCE;
    for (const key of STUDIO_PERMISSIONS) {
      expect(evidence).toContain(`'${key}'`);
    }
    expect(read("src/components/ProtectedRoute.tsx")).toMatch(/has_ai_studio_permission_v1/);
    expect(read("src/shared/auth/centralPermissions.ts")).toMatch(/can_write_product_master/);
    expect(read("src/features/uatEvidence/readOnlyUatAuditContract.ts")).toMatch(
      /get_my_role_keys/,
    );
  });

  it("exports stable P&A stage keys for Central consumption", () => {
    const exported = buildPaVisualSopCentralExport({
      schema: "pa_visual_sop_v1",
      sku: "OAS-1",
      product_id: "p1",
      slots: PA_VISUAL_SOP_SLOT_KEYS.map((key) => ({ key, image_url: null })),
    });
    expect(exported.stages).toHaveLength(6);
    expect(HERO_STUDIO_CAPTURE_CONTRACT.colorTemperatureK).toBe(5600);
    expect(HERO_STUDIO_CAPTURE_CONTRACT.modifyLogosLabelsOrGeometry).toBe(false);
  });
});
