import type { SkuCodeRule } from "@/lib/skuCodeRules";
import { invalidSkuTaxonomyMessage } from "@/lib/skuTaxonomyMap";

type SkuTaxonomyInput = Parameters<typeof invalidSkuTaxonomyMessage>[0];

/** A persisted active custom subcategory is valid only for its recorded parent. */
export function approvedSkuTaxonomyMessage(
  rules: readonly SkuCodeRule[],
  input: SkuTaxonomyInput,
): string | null {
  const category = input.category_code?.trim().toUpperCase();
  const subcategory = input.subcategory_code?.trim().toUpperCase();
  const rule = rules.find(
    (row) =>
      row.code_type === "subcategory" &&
      row.is_active !== false &&
      row.code.toUpperCase() === subcategory,
  );
  const parent = /^category:(.+)$/i
    .exec(rule?.description ?? "")?.[1]
    ?.trim()
    .toUpperCase();
  if (parent) {
    return parent === category ? null : "Choose a matching subcategory.";
  }
  return invalidSkuTaxonomyMessage(input);
}
