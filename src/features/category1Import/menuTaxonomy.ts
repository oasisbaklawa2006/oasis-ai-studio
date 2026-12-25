/**
 * The owner's menu categories → SKU taxonomy codes (Core `sku_code_rules`), plus the HSN and GST the owner
 * confirmed. Only sweets carry a tax default; every other category must state its own HSN and GST in the file.
 */
import type { Category1AuthorityRow } from "./types";

type MenuCategory = { division: string; category: string; hsn?: string; gst?: number };

const SWEETS = { hsn: "21069099", gst: 5 };

const MENU_CATEGORIES: Record<string, MenuCategory> = {
  "arabic sweets": { division: "AS", category: "BKL", ...SWEETS },
  "fusion sweets": { division: "FS", category: "FUS", ...SWEETS },
  chocolates: { division: "CH", category: "CHO" },
  dates: { division: "CH", category: "DAT" },
  dragees: { division: "CH", category: "DRG" },
  "seasoned nuts & mixes": { division: "SN", category: "NUT" },
  cookies: { division: "SN", category: "CKY" },
  honey: { division: "SN", category: "HNY" },
  tea: { division: "SN", category: "TEA" },
  namkeens: { division: "SN", category: "NMK" },
  "ready branded packs": { division: "AS", category: "RTP" },
  "premium giftings": { division: "GF", category: "HMP" },
  "semi processed": { division: "FR", category: "FRZ" },
  "packing & decoration": { division: "PK", category: "PKG" },
};

function find(category: string | null | undefined): MenuCategory | undefined {
  const key = (category ?? "").trim().toLowerCase().replace(/\s+/g, " ");
  return Object.hasOwn(MENU_CATEGORIES, key) ? MENU_CATEGORIES[key] : undefined;
}

function packagingCode(row: Category1AuthorityRow): string {
  const hint =
    `${row.primary_pack_type ?? ""} ${row.primary_pack_uom ?? ""} ${row.primary_uom ?? ""}`.toLowerCase();
  if (/\bbox\b/.test(hint)) return "RBOX";
  if (/\bkg\b/.test(hint)) return "BULK";
  return "LOOSE";
}

/** Codes Core uses to issue the SKU on approval. Null for a category outside the menu. */
export function menuSkuCodes(row: Category1AuthorityRow) {
  const match = find(row.category);
  if (!match) return null;
  return {
    division_code: match.division,
    category_code: match.category,
    subcategory_code: "ASS",
    packaging_code: packagingCode(row),
  };
}

export function withMenuTaxDefaults(row: Category1AuthorityRow): Category1AuthorityRow {
  const match = find(row.category);
  return {
    ...row,
    hsn_code: row.hsn_code ?? match?.hsn ?? null,
    gst_rate: row.gst_rate ?? match?.gst ?? null,
  };
}
