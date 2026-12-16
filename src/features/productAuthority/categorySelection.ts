import type { SkuCodeRule } from "@/lib/skuCodeRules";
import { deriveDivisionCode } from "./skuSegments";
import { scopeSubcategories } from "./useTaxonomy";

/** Apply a completed category choice to the latest form, not the initiating render's snapshot. */
export function applyCategorySelection(
  current: Record<string, unknown>,
  categoryCode: string,
  categoryLabel: string,
  rules: readonly SkuCodeRule[],
): Record<string, unknown> {
  const divisions = rules.filter((row) => row.code_type === "division").map((row) => row.code);
  const priorDivision = String(current.division_code ?? "");
  const division = deriveDivisionCode(categoryCode, divisions, priorDivision);
  const subcategory = String(current.subcategory_code ?? "").toUpperCase();
  const compatible = scopeSubcategories(rules, categoryCode, division ?? priorDivision).some(
    (option) => option.v.toUpperCase() === subcategory,
  );
  return {
    ...current,
    category_code: categoryCode,
    category: categoryLabel,
    ...(division ? { division_code: division } : {}),
    ...(subcategory && !compatible ? { subcategory_code: "", subcategory: "" } : {}),
  };
}
