import { describe, expect, it } from "vitest";
import { FAST_CREATE_SALE_TYPES } from "@/features/productAuthority/saleType";
import {
  emptyFastCreateDraft,
  fastCreateFormPatchFromDraft,
  fastCreateMissingDraftFields,
  fastCreateReadinessCategories,
  validFastCreatePackQuantity,
} from "./fastCreateDraft";
import { verifiedFastCreateContentQuantity } from "./saveFastCreateProduct";

describe("Fast Create sale types", () => {
  it("offers only the three types Fast Create persists", () => {
    expect(FAST_CREATE_SALE_TYPES.map((t) => t.key)).toEqual([
      "retail_ready_pack",
      "b2b_horeca",
      "gift_hamper",
    ]);
  });
});

describe("pack content quantity", () => {
  it("accepts whole pieces and positive decimal weights only", () => {
    expect(validFastCreatePackQuantity("6", "pcs")).toBe(true);
    expect(validFastCreatePackQuantity("6.5", "pcs")).toBe(false);
    expect(validFastCreatePackQuantity("500", "g")).toBe(true);
    expect(validFastCreatePackQuantity("0.25", "kg")).toBe(true);
    expect(validFastCreatePackQuantity("1e3", "g")).toBe(false);
    expect(validFastCreatePackQuantity("-5", "g")).toBe(false);
    expect(validFastCreatePackQuantity("0", "kg")).toBe(false);
    expect(validFastCreatePackQuantity("", "g")).toBe(false);
    expect(validFastCreatePackQuantity(".5", "kg")).toBe(true);
    expect(validFastCreatePackQuantity("5.", "g")).toBe(false);
    expect(validFastCreatePackQuantity("1.2.3", "g")).toBe(false);
    expect(validFastCreatePackQuantity(".", "g")).toBe(false);
  });

  it("a 500 g retail pack validates and never becomes a piece count", () => {
    const draft = {
      ...emptyFastCreateDraft(),
      productName: "Baklawa box",
      categoryKey: "baklawa" as const,
      packagingCode: "RBOX",
      packagingLabel: "Rigid Box",
      resolvedSku: "OAS-X",
      qtyPerPack: "500",
      packContentUnit: "g" as const,
      mrp: "450",
    };
    expect(fastCreateMissingDraftFields(fastCreateReadinessCategories(draft))).toEqual([]);
    const patch = fastCreateFormPatchFromDraft(draft);
    expect(patch).toMatchObject({ qty_per_pack: "500", qty_content_uom: "g", net_weight_g: "500" });
    expect(patch.pcs_per_pack).toBeUndefined();
    expect(String(patch.pack_size)).toContain("500 g");
    expect(verifiedFastCreateContentQuantity("retail_ready_pack", patch)).toEqual({
      value: 500,
      unit: "g",
    });
  });

  it("converts kilograms to grams for net weight and keeps pieces as pieces", () => {
    const base = { ...emptyFastCreateDraft(), productName: "Nuts", qtyPerPack: "0.25" };
    const kg = fastCreateFormPatchFromDraft({ ...base, packContentUnit: "kg" });
    expect(kg).toMatchObject({ qty_content_uom: "kg", net_weight_g: "250" });
    const pcs = fastCreateFormPatchFromDraft({ ...base, qtyPerPack: "6", packContentUnit: "pcs" });
    expect(pcs).toMatchObject({ pcs_per_pack: "6", qty_content_uom: "pcs" });
  });

  it("rejects an invalid weight at submit time", () => {
    expect(() =>
      verifiedFastCreateContentQuantity("retail_ready_pack", {
        qty_content_uom: "g",
        qty_per_pack: "abc",
      }),
    ).toThrow(/pack weight/);
  });
});
