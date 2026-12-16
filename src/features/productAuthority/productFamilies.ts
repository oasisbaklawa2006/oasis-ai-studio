/**
 * Master Specification V1.2 — the seven agreed product families.
 *
 * `product_class` (existing column + enum-like string) is derived from the family so every
 * downstream consumer keeps working. The family key is also written to the existing
 * `products.product_family` text column — but only when staff explicitly pick a family, so
 * legacy values (`bulk_sweets`, `retail_pack`, `hampers`, …) are never rewritten.
 */
export type ProductFamilyKey =
  | "countable_bulk_sweets"
  | "non_countable_bulk"
  | "ready_to_sell_branded_packs"
  | "gift_boxes"
  | "premium_hampers_lifestyle"
  | "semi_processed_frozen"
  | "packaging_decorative_materials";

export type ProductFamily = {
  key: ProductFamilyKey;
  label: string;
  productClass: string;
  help: string;
};

export const PRODUCT_FAMILIES: readonly ProductFamily[] = [
  {
    key: "countable_bulk_sweets",
    label: "1. Countable Bulk Sweets",
    productClass: "bulk_loose_product",
    help: "Sold loose by weight but countable by piece (e.g. baklawa pieces, dates). Pieces per kg matters.",
  },
  {
    key: "non_countable_bulk",
    label: "2. Non-Countable Bulk Products",
    productClass: "bulk_loose_product",
    help: "Sold loose by weight or volume, not counted per piece (e.g. nuts, mixes, dragees).",
  },
  {
    key: "ready_to_sell_branded_packs",
    label: "3. Ready-to-Sell Branded Packs",
    productClass: "ready_pack",
    help: "Fixed-content retail packs with a pack size (e.g. 500 g jar, 6-pc box).",
  },
  {
    key: "gift_boxes",
    label: "4. Gift Boxes",
    productClass: "gift_hamper",
    help: "Assembled gift boxes with a defined content list.",
  },
  {
    key: "premium_hampers_lifestyle",
    label: "5. Premium Hampers & Lifestyle Gifts",
    productClass: "gift_hamper",
    help: "Premium hampers and lifestyle gift sets built from several components.",
  },
  {
    key: "semi_processed_frozen",
    label: "6. Semi-Processed & Frozen Materials",
    productClass: "semi_prepared_frozen",
    help: "Intermediate or frozen goods that are finished before sale.",
  },
  {
    key: "packaging_decorative_materials",
    label: "7. Packaging & Decorative Materials",
    productClass: "packaging_decoration_material",
    help: "Boxes, trays, ribbons and decoration used to pack or present products.",
  },
] as const;

/** Legacy class kept visible only for records that already carry it. */
const LEGACY_SERVICE_CLASS = {
  key: "service_or_customization",
  label: "Services & Customisation (legacy)",
  productClass: "service_or_customization",
} as const;

const BY_KEY = new Map(PRODUCT_FAMILIES.map((f) => [f.key as string, f]));

/** Legacy `products.product_family` text values → closest display family (display only). */
const LEGACY_FAMILY_ALIASES = new Map<string, ProductFamilyKey>(
  Object.entries({
    bulk_sweets: "countable_bulk_sweets",
    retail_pack: "ready_to_sell_branded_packs",
    hampers: "premium_hampers_lifestyle",
    goldware: "premium_hampers_lifestyle",
    dragees: "non_countable_bulk",
  } as Record<string, ProductFamilyKey>),
);

const CLASS_DEFAULT_FAMILY = new Map<string, ProductFamilyKey>(
  Object.entries({
    bulk_loose_product: "countable_bulk_sweets",
    ready_pack: "ready_to_sell_branded_packs",
    gift_hamper: "gift_boxes",
    semi_prepared_frozen: "semi_processed_frozen",
    packaging_decoration_material: "packaging_decorative_materials",
  } as Record<string, ProductFamilyKey>),
);

export function familyByKey(key: string | null | undefined): ProductFamily | null {
  return key ? (BY_KEY.get(key) ?? null) : null;
}

/**
 * Resolve the family to show for a record. Explicit new-style family wins, then a legacy alias,
 * then the family implied by the stored class. Returns "" when nothing can be inferred.
 */
export function resolveDisplayFamilyKey(input: {
  product_family?: string | null;
  product_class?: string | null;
}): string {
  const raw = String(input.product_family ?? "")
    .trim()
    .toLowerCase();
  if (BY_KEY.has(raw)) return raw;
  const legacy = LEGACY_FAMILY_ALIASES.get(raw);
  if (legacy) return legacy;
  const cls = String(input.product_class ?? "").trim();
  return CLASS_DEFAULT_FAMILY.get(cls) ?? "";
}

/** Dropdown options. A record on the legacy service class keeps its legacy option. */
export function familyOptions(currentClass?: string | null): { v: string; label: string }[] {
  const options = PRODUCT_FAMILIES.map((f) => ({ v: f.key as string, label: f.label }));
  if (currentClass === LEGACY_SERVICE_CLASS.productClass) {
    options.push({ v: LEGACY_SERVICE_CLASS.key, label: LEGACY_SERVICE_CLASS.label });
  }
  return options;
}

/**
 * Apply a family choice to the form. Returns the patch to merge. Choosing the legacy service
 * option keeps `product_class` untouched semantics (maps to itself) and never writes a family.
 */
export function applyFamilyChoice(key: string): { product_class: string; product_family?: string } {
  if (key === LEGACY_SERVICE_CLASS.key) {
    return { product_class: LEGACY_SERVICE_CLASS.productClass };
  }
  const family = familyByKey(key);
  if (!family) return { product_class: "" };
  return { product_class: family.productClass, product_family: family.key };
}

/** True only for the seven new-style family keys (legacy text values are never rewritten). */
export function isV12FamilyKey(value: unknown): value is ProductFamilyKey {
  return typeof value === "string" && BY_KEY.has(value);
}
