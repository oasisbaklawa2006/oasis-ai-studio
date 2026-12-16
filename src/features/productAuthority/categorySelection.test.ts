import { describe, expect, it } from "vitest";
import type { SkuCodeRule } from "@/lib/skuCodeRules";
import { applyCategorySelection } from "./categorySelection";

describe("asynchronous category selection", () => {
  const rules: SkuCodeRule[] = [
    { code_type: "division", code: "AS", label: "Arabic sweets" },
    { code_type: "division", code: "CH", label: "Chocolate" },
    { code_type: "subcategory", code: "ROL", label: "Roll" },
    { code_type: "subcategory", code: "ASS", label: "Assorted" },
    { code_type: "subcategory", code: "CDR", label: "Durum", description: "category:BKL" },
  ];

  it("clears a subcategory selected while category creation was pending", () => {
    const current = {
      category_code: "BKL",
      division_code: "AS",
      subcategory_code: "ROL",
      subcategory: "Roll",
      product_name: "Human edit",
    };
    expect(applyCategorySelection(current, "DAT", "Dates", rules)).toEqual({
      ...current,
      category_code: "DAT",
      category: "Dates",
      division_code: "CH",
      subcategory_code: "",
      subcategory: "",
    });
  });

  it("retains compatible subcategories and respects persisted custom parents", () => {
    const current = { subcategory_code: "ASS", subcategory: "Assorted" };
    expect(applyCategorySelection(current, "DAT", "Dates", rules)).toMatchObject(current);
    const custom = { subcategory_code: "CDR", subcategory: "Durum" };
    expect(applyCategorySelection(custom, "BKL", "Baklawa", rules)).toMatchObject(custom);
    expect(applyCategorySelection(custom, "DAT", "Dates", rules)).toMatchObject({
      subcategory_code: "",
      subcategory: "",
    });
  });
});
