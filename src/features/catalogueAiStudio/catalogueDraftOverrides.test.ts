import { describe, expect, it } from "vitest";
import {
  generateCatalogueDraftContent,
  generateCatalogueImagePrompts,
} from "./catalogueContentGenerators";
import { applyDraftOverrides, type DraftOverrides } from "./catalogueDraftOverrides";
import { computeCatalogueProductReadiness } from "./catalogueProductReadiness";

describe("Catalogue Studio same-product refresh", () => {
  it("uses fresh carton readiness and generated facts while preserving only edited fields", () => {
    const initial = {
      id: "coconut",
      product_name: "Coconut Durum",
      master_carton_qty: 10,
      carton_dimensions_cm: null,
    };
    const refreshed = {
      ...initial,
      carton_dimensions_cm: "L 40 cm × W 30 cm × H 20 cm",
      storage_instructions: "Keep dry",
    };
    const dirty: DraftOverrides = {
      productId: initial.id,
      content: { catalogue_title: "My unsaved title" },
      prompts: { hero_image_prompt: "" },
    };
    const before = computeCatalogueProductReadiness(initial);
    const after = computeCatalogueProductReadiness(refreshed);
    expect(before.categories.find((c) => c.key === "carton_packaging")?.state).toBe("warn");
    expect(after.categories.find((c) => c.key === "carton_packaging")?.state).toBe("pass");
    expect(after.score).toBeGreaterThan(before.score);
    const base = {
      productId: refreshed.id,
      content: generateCatalogueDraftContent(refreshed),
      prompts: generateCatalogueImagePrompts(refreshed),
    };
    const editor = applyDraftOverrides(base, dirty);
    expect(editor.content.catalogue_title).toBe("My unsaved title");
    expect(editor.prompts.hero_image_prompt).toBe("");
    expect(editor.content.storage_shelf_life_copy).toBe(base.content.storage_shelf_life_copy);
    expect(editor.content.storage_shelf_life_copy).not.toBe(
      generateCatalogueDraftContent(initial).storage_shelf_life_copy,
    );
    expect(applyDraftOverrides(base, null)).toBe(base);
    const other = { ...base, productId: "another" };
    expect(applyDraftOverrides(other, dirty)).toBe(other);
  });

  it("does not regenerate saved copy merely because source truth changed", () => {
    const product = { product_name: "Coconut Durum" };
    const saved = {
      productId: "coconut",
      content: { ...generateCatalogueDraftContent(product), catalogue_title: "Approved title" },
      prompts: generateCatalogueImagePrompts(product),
    };
    expect(applyDraftOverrides(saved, null)).toBe(saved);
    expect(
      applyDraftOverrides(saved, {
        productId: "coconut",
        content: { short_description: "Unsaved copy" },
      }).content.catalogue_title,
    ).toBe("Approved title");
  });
});
