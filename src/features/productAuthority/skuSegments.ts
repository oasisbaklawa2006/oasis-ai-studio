/** Behind-the-scenes SKU segment derivation + plain-English SKU errors. */

const DIVISION_BY_CATEGORY: Record<string, string> = {
  BKL: "AS",
  KNF: "AS",
  DAT: "CH",
  DRG: "CH",
  CHO: "CH",
  FUS: "FS",
  HMP: "GF",
  FRZ: "FR",
};

export type SkuSegments = {
  division_code: string | null;
  category_code: string | null;
  subcategory_code: string | null;
  packaging_code: string | null;
};

/** Division follows the category. Falls back to a still-valid existing division. */
export function deriveDivisionCode(
  categoryCode: string | null | undefined,
  activeDivisions: readonly string[],
  current?: string | null,
): string | null {
  const wanted = DIVISION_BY_CATEGORY[String(categoryCode ?? "").toUpperCase()];
  if (wanted && activeDivisions.includes(wanted)) return wanted;
  if (current && activeDivisions.includes(current)) return current;
  return null;
}

/** Plain list of what still blocks Generate SKU. */
export function missingSkuInputs(s: SkuSegments): string[] {
  const out: string[] = [];
  if (!s.category_code) out.push("Category");
  if (!s.subcategory_code) out.push("Subcategory");
  if (!s.packaging_code) out.push("Packaging");
  return out;
}

export function plainSkuError(raw: unknown): string {
  const msg = String((raw as { message?: unknown } | null)?.message ?? raw ?? "").toLowerCase();
  if (!msg) return "The SKU could not be created. Please try again.";
  if (msg.includes("sku_code_rules") || msg.includes("no active") || msg.includes("zero active"))
    return "The SKU code list is not available right now. Ask an admin to check the SKU code setup, or use Override SKU with a reason.";
  if (msg.includes("duplicate") || msg.includes("already exists") || msg.includes("unique"))
    return "That SKU is already used by another product. Generate a new one or choose a different code.";
  if (
    msg.includes("permission") ||
    msg.includes("not authori") ||
    msg.includes("rls") ||
    msg.includes("denied")
  )
    return "You do not have permission to create SKUs. Ask an admin to generate it for you.";
  if (msg.includes("jwt") || msg.includes("not authenticated") || msg.includes("401"))
    return "Your sign-in has expired. Please sign in again.";
  if (msg.includes("invalid") || msg.includes("unknown code") || msg.includes("not found"))
    return "One of the SKU parts is not recognised. Re-pick Category, Subcategory and Packaging.";
  if (msg.includes("fetch") || msg.includes("network") || msg.includes("timeout"))
    return "Could not reach the server. Check your connection and try again.";
  return "The SKU could not be created. Please try again, or ask an admin if it keeps failing.";
}
