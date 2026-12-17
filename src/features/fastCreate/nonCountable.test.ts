import { describe, expect, it } from "vitest";
import {
  emptyFastCreateDraft,
  fastCreateFormPatchFromDraft,
  fastCreateReadinessCategories,
  isWeightBasedFastCreateCategory,
} from "./fastCreateDraft";

describe("non-countable Fast Create products", () => {
  it.each(["nuts", "dragees"] as const)("requires a weight unit for %s", (categoryKey) => {
    const draft = { ...emptyFastCreateDraft(), categoryKey, qtyPerPack: "500" };
    expect(isWeightBasedFastCreateCategory(categoryKey)).toBe(true);
    expect(fastCreateReadinessCategories(draft).find((c) => c.key === "qty_per_pack")?.state).toBe(
      "missing",
    );
    expect(fastCreateFormPatchFromDraft(draft)).not.toHaveProperty("pcs_per_pack");
    const weighted = { ...draft, packContentUnit: "g" as const };
    expect(
      fastCreateReadinessCategories(weighted).find((c) => c.key === "qty_per_pack")?.state,
    ).toBe("pass");
    expect(fastCreateFormPatchFromDraft(weighted)).toMatchObject({
      qty_per_pack: "500",
      qty_content_uom: "g",
      net_weight_g: "500",
    });
  });

  it("keeps counted packs available for other categories", () => {
    expect(isWeightBasedFastCreateCategory("baklawa")).toBe(false);
  });
});
