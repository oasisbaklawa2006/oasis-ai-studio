import { describe, expect, it } from "vitest";
import { assertPreviewNotProduction } from "./previewProductionGuard";

const production = "https://tcxvcatsqqertcnycuop.supabase.co";
const uat = "https://txtvhhteyifqcgqxdtsi.supabase.co";

describe("assertPreviewNotProduction", () => {
  it("blocks a preview bound to Production, whatever the letter case", () => {
    expect(() => assertPreviewNotProduction("preview", production)).toThrow("Production");
    expect(() => assertPreviewNotProduction("preview", production.toUpperCase())).toThrow(
      "Production",
    );
  });

  it("blocks a preview bound to the Production custom domain", () => {
    expect(() => assertPreviewNotProduction("preview", "https://api.oasisbaklawa.com/")).toThrow(
      "Production",
    );
  });

  it("allows a preview bound to UAT or with no backend", () => {
    expect(() => assertPreviewNotProduction("preview", uat)).not.toThrow();
    expect(() => assertPreviewNotProduction("preview", undefined)).not.toThrow();
  });

  it("leaves production and local builds alone", () => {
    expect(() => assertPreviewNotProduction("production", production)).not.toThrow();
    expect(() => assertPreviewNotProduction(undefined, production)).not.toThrow();
  });
});
