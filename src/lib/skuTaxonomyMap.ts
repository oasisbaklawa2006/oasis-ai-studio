/**
 * Pilot-safe SKU taxonomy filters — frontend mapping until sku_code_rules.parent_code ships.
 * Division → category is not enforced here; only subcategory is filtered by category_code.
 * Packaging is intentionally NOT filtered: every active packaging code is selectable.
 */

const CATEGORY_SUBCATEGORY_MAP: Readonly<Record<string, readonly string[]>> = {
  BKL: ["PYR", "ROL", "BIR", "KAT", "SQR", "ASS", "PST", "CSH", "ALM", "MIX"],
  KNF: ["KNF", "KDF", "KTF"],
  DAT: ["ASS", "MIX", "PST"],
  DRG: ["MIX", "PST", "CSH", "ALM"],
  HMP: ["EID", "DWL", "WED", "ASS"],
  NUT: ["MIX", "ASS"],
  CKE: ["SQR", "ASS"],
  FUS: ["ASS", "MIX"],
  /** Frozen / semi-prepared (division FR) — kunafa-style subcategories only */
  FRZ: ["KNF", "KDF", "KTF", "ASS"],
  BOX: ["ASS", "MIX"],
  JAR: ["ASS", "MIX"],
  RAW: ["ASS", "MIX"],
};

/** Division FR uses frozen subcategory set when category is not more specific */
const FROZEN_DIVISION_SUBCATEGORIES = CATEGORY_SUBCATEGORY_MAP.FRZ;

export type SkuCodeOption = { code: string; label: string; code_type: string };

export function allowedSubcategoryCodes(
  categoryCode: string | null | undefined,
  divisionCode?: string | null,
): readonly string[] | null {
  const cat = categoryCode?.trim().toUpperCase();
  if (cat && CATEGORY_SUBCATEGORY_MAP[cat]) {
    return CATEGORY_SUBCATEGORY_MAP[cat];
  }
  if (divisionCode?.trim().toUpperCase() === "FR") {
    return FROZEN_DIVISION_SUBCATEGORIES;
  }
  return null;
}

export function filterSkuCodeOptions(
  options: SkuCodeOption[],
  allowedCodes: readonly string[] | null,
): SkuCodeOption[] {
  if (!allowedCodes?.length) return options;
  const allowed = new Set(allowedCodes.map((c) => c.toUpperCase()));
  const filtered = options.filter((o) => allowed.has(o.code.toUpperCase()));
  return filtered.length ? filtered : options;
}

function isSubcategoryAllowedForCategory(
  categoryCode: string | null | undefined,
  subcategoryCode: string | null | undefined,
  divisionCode?: string | null,
): boolean {
  if (!subcategoryCode) return true;
  const allowed = allowedSubcategoryCodes(categoryCode, divisionCode);
  if (!allowed) return true;
  return allowed.includes(subcategoryCode.toUpperCase());
}

export function isValidSkuTaxonomyCombination(args: {
  category_code?: string | null;
  subcategory_code?: string | null;
  packaging_code?: string | null;
  division_code?: string | null;
  product_class?: string | null;
}): { valid: boolean; message?: string } {
  const { category_code, subcategory_code, division_code } = args;

  if (
    category_code &&
    subcategory_code &&
    !isSubcategoryAllowedForCategory(category_code, subcategory_code, division_code)
  ) {
    return {
      valid: false,
      message: `Subcategory ${subcategory_code} is not valid for category ${category_code}. Choose a matching subcategory.`,
    };
  }

  return { valid: true };
}

export function invalidSkuTaxonomyMessage(args: {
  category_code?: string | null;
  subcategory_code?: string | null;
  packaging_code?: string | null;
  division_code?: string | null;
  product_class?: string | null;
}): string | null {
  const result = isValidSkuTaxonomyCombination(args);
  return result.valid ? null : (result.message ?? "Invalid SKU taxonomy combination.");
}
