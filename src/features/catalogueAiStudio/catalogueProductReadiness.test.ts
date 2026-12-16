import { describe, expect, it } from "vitest";
import { computeCatalogueProductReadiness } from "./catalogueProductReadiness";

describe("computeCatalogueProductReadiness — hero image category", () => {
  it("passes when hero_image_url is set directly on the input", () => {
    const { categories } = computeCatalogueProductReadiness({
      hero_image_url: "https://cdn.example/hero.jpg",
    });
    expect(categories.find((c) => c.key === "hero_image")?.state).toBe("pass");
  });

  it("is missing when hero_image_url is blank", () => {
    const { categories } = computeCatalogueProductReadiness({});
    expect(categories.find((c) => c.key === "hero_image")?.state).toBe("missing");
  });

  it(
    "reflects a media-authority-resolved hero URL passed in place of the raw column " +
      "(CatalogueProductStudio.tsx feeds mediaSummary.heroUrl here so readiness never disagrees " +
      "with the anchor/Media tab — Bugbot regression)",
    () => {
      // Simulates the exact override CatalogueProductStudio.tsx applies: the raw column is blank,
      // but an approved product_media hero row resolves a URL via summarizeCatalogueMedia().
      const rawColumnBlank = { hero_image_url: null };
      const mediaResolvedHeroUrl = "https://cdn.example/approved-hero.jpg";
      const { categories } = computeCatalogueProductReadiness({
        ...rawColumnBlank,
        hero_image_url: mediaResolvedHeroUrl,
      });
      expect(categories.find((c) => c.key === "hero_image")?.state).toBe("pass");
    },
  );

  it(
    "does NOT fall back to the raw hero_image_url column when mediaSummary.heroUrl is null " +
      "(Bugbot regression: a `?? selected.hero_image_url` fallback on the page used to re-leak " +
      "the legacy column here even when product_media rows exist with no approved hero — the page " +
      "now passes mediaSummary.heroUrl straight through with no further fallback)",
    () => {
      const { categories } = computeCatalogueProductReadiness({
        hero_image_url: null,
      });
      expect(categories.find((c) => c.key === "hero_image")?.state).toBe("missing");
    },
  );
});

describe("computeCatalogueProductReadiness — identity vs. overall label", () => {
  it(
    "overallLabel is 'Not ready' the moment ANY category is missing, even when identity itself " +
      "passes (CatalogueProductStudio.tsx's AI-generation gate must check the identity category " +
      "directly, not overallLabel, or it wrongly blocks generation for products only missing an " +
      "unrelated field like hero image or pricing — Bugbot regression)",
    () => {
      const { categories, overallLabel } = computeCatalogueProductReadiness({
        product_name: "Pineapple Dragees",
        short_description: "A short summary.",
        // Every other category is intentionally left blank/missing.
      });
      expect(categories.find((c) => c.key === "identity")?.state).toBe("pass");
      expect(overallLabel).toBe("Not ready");
    },
  );
});

describe("computeCatalogueProductReadiness — carton packaging", () => {
  const cartonState = (input: Parameters<typeof computeCatalogueProductReadiness>[0]) =>
    computeCatalogueProductReadiness(input).categories.find((c) => c.key === "carton_packaging");

  it("is satisfied only by shipping carton dimensions plus a carton quantity", () => {
    expect(
      cartonState({ master_carton_qty: 10, carton_dimensions_cm: "L 40 cm × W 30 cm × H 20 cm" })
        ?.state,
    ).toBe("pass");
  });

  it("is not satisfied by product dimensions, in text or structured form", () => {
    const withProductSize = cartonState({
      master_carton_qty: 10,
      product_dimensions_cm: "L 32 cm × W 34 cm × H 26 cm",
      dimension_l_cm: 32,
      dimension_w_cm: 34,
      dimension_h_cm: 26,
    });
    expect(withProductSize?.state).toBe("warn");
    expect(withProductSize?.nextAction).toMatch(/carton dimensions/i);
  });
});
