import {
  type CategoryDefaultPatch,
  type FastCreateCategoryKey,
  getCategoryDefaults,
} from "./categoryDefaults";

export type AutoFilledField = { field: keyof CategoryDefaultPatch; label: string; value: string };

const LABELS: [keyof CategoryDefaultPatch, string][] = [
  ["category", "Category"],
  ["subcategory", "Subcategory"],
  ["product_class", "Product class"],
  ["main_department", "Main department"],
  ["production_department", "Production department"],
  ["primary_uom", "Primary UOM"],
  ["b2b_uom", "B2B UOM"],
  ["retail_uom", "Retail UOM"],
  ["primary_pack_type", "Pack type"],
  ["moq_value", "MOQ"],
  ["hsn_code", "HSN"],
  ["gst_rate", "GST %"],
  ["shelf_life_days", "Shelf life (days)"],
  ["storage_instructions", "Storage"],
];

/**
 * Preset values a category pre-fills, for the "Auto-filled — review" note.
 * An unclassified product ("other") returns nothing: it must not appear to carry
 * category-derived tax or storage facts that nobody classified.
 */
export function describeAutoFilledDefaults(
  key: FastCreateCategoryKey | "" | null | undefined,
): AutoFilledField[] {
  if (!key || key === "other") return [];
  const preset = new Map<string, unknown>(Object.entries(getCategoryDefaults(key)));
  return LABELS.flatMap(([field, label]) => {
    const value = preset.get(field);
    return value === undefined || value === "" ? [] : [{ field, label, value: String(value) }];
  });
}

export const AUTO_FILLED_REVIEW_LABEL = "Auto-filled — review";
