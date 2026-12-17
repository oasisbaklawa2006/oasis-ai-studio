import { ARCHETYPE_DEFAULTS, type ProductArchetype } from "./archetypes";

/** Every field/section the Product Builder can show. Inapplicable ones are NOT rendered at all. */
export type BuilderFieldKey =
  | "fssai"
  | "ingredients"
  | "allergens"
  | "nutrition"
  | "dietary_type"
  | "shelf_life"
  | "storage_temp"
  | "piece_weight_g"
  | "pieces_per_kg"
  | "pieces_per_primary_pack"
  | "kg_per_primary_pack"
  | "storage_modes"
  | "chilled_spec"
  | "frozen_spec"
  | "pallet"
  | "hamper_bom"
  | "hamper_billing"
  | "carton_fitment"
  | "carton_mapping"
  | "pack_code"
  | "gst_chips"
  | "quotation_cost";

export type VisibilityContext = {
  archetype: ProductArchetype;
  /** Operator-selected storage modes (always includes at least ambient). */
  storageModes: readonly string[];
  /** Operator toggled the optional chilled/frozen sub-sections open on an ambient item. */
  showAltStorage: boolean;
  exportEnabled: boolean;
};

const FOOD_ONLY: readonly BuilderFieldKey[] = [
  "fssai",
  "ingredients",
  "allergens",
  "nutrition",
  "shelf_life",
  "storage_temp",
  "piece_weight_g",
  "pieces_per_kg",
  "kg_per_primary_pack",
];

/** Nuts, dragees and mixes are sold by weight and are not counted per piece. */
const NON_COUNTABLE: ReadonlySet<ProductArchetype> = new Set<ProductArchetype>([
  "nuts_dragees_mixes",
]);

/**
 * Zero-NA rule: returns whether a field is rendered. A field that does not apply returns
 * false and must be omitted from the tree (never disabled, never shown as "N/A").
 */
export function isFieldVisible(ctx: VisibilityContext, key: BuilderFieldKey): boolean {
  const d = ARCHETYPE_DEFAULTS[ctx.archetype];
  if (d.non_edible && FOOD_ONLY.includes(key)) return false;
  if (d.non_edible && (key === "dietary_type" || key === "pieces_per_primary_pack")) return false;

  switch (key) {
    case "dietary_type":
      // Core backfills NULL for hampers; only edible, non-hamper items carry a diet type.
      return !d.hamper_authoring;
    case "piece_weight_g":
    case "pieces_per_kg":
      return !NON_COUNTABLE.has(ctx.archetype) && !d.hamper_authoring;
    case "pieces_per_primary_pack":
      return !NON_COUNTABLE.has(ctx.archetype);
    case "kg_per_primary_pack":
      return !d.hamper_authoring;
    case "storage_modes":
      return d.multi_storage_modes;
    case "chilled_spec":
      return !d.non_edible && ctx.storageModes.includes("chilled");
    case "frozen_spec":
      return !d.non_edible && ctx.storageModes.includes("frozen");
    case "pallet":
      return ctx.exportEnabled;
    case "hamper_bom":
    case "hamper_billing":
      return d.hamper_authoring;
    case "carton_fitment":
      return d.carton_fitment_selector;
    case "carton_mapping":
      return d.carton_mapping !== null;
    case "pack_code":
      return d.multi_storage_modes;
    case "gst_chips":
      return d.gst_chips !== null;
    case "quotation_cost":
      return d.non_edible;
    default:
      return true;
  }
}

/** Optional chilled/frozen sub-sections for single-state ambient items, shown only on toggle. */
export function altStorageSpecsVisible(ctx: VisibilityContext): boolean {
  const d = ARCHETYPE_DEFAULTS[ctx.archetype];
  if (d.non_edible || d.multi_storage_modes) return false;
  const onlyAmbient = ctx.storageModes.length === 1 && ctx.storageModes[0] === "ambient";
  return !onlyAmbient || ctx.showAltStorage;
}

export function visibleFieldKeys(ctx: VisibilityContext): BuilderFieldKey[] {
  const all: BuilderFieldKey[] = [
    "fssai",
    "ingredients",
    "allergens",
    "nutrition",
    "dietary_type",
    "shelf_life",
    "storage_temp",
    "piece_weight_g",
    "pieces_per_kg",
    "pieces_per_primary_pack",
    "kg_per_primary_pack",
    "storage_modes",
    "chilled_spec",
    "frozen_spec",
    "pallet",
    "hamper_bom",
    "hamper_billing",
    "carton_fitment",
    "carton_mapping",
    "pack_code",
    "gst_chips",
    "quotation_cost",
  ];
  return all.filter((k) => isFieldVisible(ctx, k));
}
