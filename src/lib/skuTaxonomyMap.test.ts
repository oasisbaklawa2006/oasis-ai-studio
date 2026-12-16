import { describe, expect, it } from "vitest";
import {
  allowedSubcategoryCodes,
  filterSkuCodeOptions,
  isValidSkuTaxonomyCombination,
} from "./skuTaxonomyMap";

describe("skuTaxonomyMap", () => {
  it("filters Baklawa subcategories only for BKL", () => {
    const allowed = allowedSubcategoryCodes("BKL");
    expect(allowed).toContain("PYR");
    expect(allowed).toContain("PST");
    expect(allowed).not.toContain("EID");
    expect(allowed).not.toContain("KNF");
  });

  it("does not allow Baklawa geometry subcategories for Chocolate DRG", () => {
    const allowed = allowedSubcategoryCodes("DRG");
    expect(allowed).toContain("MIX");
    expect(allowed).not.toContain("PYR");
    expect(allowed).not.toContain("ROL");
  });

  it("never rejects a packaging code (all active packaging codes stay selectable)", () => {
    for (const packaging_code of [
      "MAPTRAY",
      "666",
      "888",
      "PAPERBOX",
      "RBOX",
      "CRYSTAL",
      "TIN",
      "FROZEN",
    ]) {
      expect(
        isValidSkuTaxonomyCombination({
          category_code: "BKL",
          subcategory_code: "ASS",
          packaging_code,
          product_class: "bulk_loose_product",
        }).valid,
      ).toBe(true);
    }
  });

  it("blocks invalid category/subcategory combination", () => {
    const result = isValidSkuTaxonomyCombination({
      category_code: "DRG",
      subcategory_code: "PYR",
      packaging_code: "LOOSE",
      product_class: "bulk_loose_product",
    });
    expect(result.valid).toBe(false);
    expect(result.message).toMatch(/Subcategory/);
  });

  it("filterSkuCodeOptions returns subset when mapping exists", () => {
    const options = [
      { code: "PYR", label: "Pyramid", code_type: "subcategory" },
      { code: "EID", label: "Eid", code_type: "subcategory" },
    ];
    const filtered = filterSkuCodeOptions(options, allowedSubcategoryCodes("BKL"));
    expect(filtered.map((o) => o.code)).toEqual(["PYR"]);
  });
});
