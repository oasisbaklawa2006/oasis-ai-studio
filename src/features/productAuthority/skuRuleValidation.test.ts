import { describe, expect, it } from "vitest";
import type { SkuCodeRule } from "@/lib/skuCodeRules";
import { approvedSkuTaxonomyMessage } from "./skuRuleValidation";
import { mergeSkuRules, scopeSubcategories } from "./useTaxonomy";

describe("live SKU taxonomy", () => {
  const existing: SkuCodeRule[] = [{ code_type: "subcategory", code: "ROL", label: "Roll" }];
  const added: SkuCodeRule = {
    code_type: "subcategory",
    code: "CDR",
    label: "Coconut Durum",
    is_active: true,
    description: "category:BKL",
  };

  it("permits generation immediately after a successful custom subcategory insert", () => {
    const input = { category_code: "BKL", subcategory_code: "CDR" };
    expect(approvedSkuTaxonomyMessage(existing, input)).not.toBeNull();
    const live = mergeSkuRules(existing, [added]);
    expect(approvedSkuTaxonomyMessage(live, input)).toBeNull();
    expect(scopeSubcategories(live, "BKL")).toContainEqual({ v: "CDR", label: "Coconut Durum" });
    expect(scopeSubcategories(live, "DAT")).not.toContainEqual({
      v: "CDR",
      label: "Coconut Durum",
    });
    expect(approvedSkuTaxonomyMessage(live, { ...input, category_code: "DAT" })).not.toBeNull();
  });

  it("retains locally inserted rules after an older hydration and avoids duplicate rows", () => {
    expect(mergeSkuRules(existing, [added])).toEqual([...existing, added]);
    expect(mergeSkuRules([...existing, added], [added])).toEqual([...existing, added]);
  });
});
