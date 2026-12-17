import type { ProductFamilyKey } from "@/features/productAuthority/productFamilies";

/**
 * Product Builder archetypes (Core contract v1, Core PR #726). An archetype is derived from
 * the existing product family; it never writes a new persisted column by itself.
 */
export type ProductArchetype =
  | "loose_countable"
  | "nuts_dragees_mixes"
  | "retail_ready"
  | "semi_processed"
  | "packaging_decoration"
  | "luxury_gifting";

const FAMILY_TO_ARCHETYPE = new Map<ProductFamilyKey, ProductArchetype>(
  Object.entries({
    countable_bulk_sweets: "loose_countable",
    non_countable_bulk: "nuts_dragees_mixes",
    ready_to_sell_branded_packs: "retail_ready",
    gift_boxes: "luxury_gifting",
    premium_hampers_lifestyle: "luxury_gifting",
    semi_processed_frozen: "semi_processed",
    packaging_decorative_materials: "packaging_decoration",
  } as Record<ProductFamilyKey, ProductArchetype>) as [ProductFamilyKey, ProductArchetype][],
);

export function archetypeFromFamily(
  family: ProductFamilyKey | "" | null | undefined,
): ProductArchetype | null {
  return family ? (FAMILY_TO_ARCHETYPE.get(family) ?? null) : null;
}

/** Stored `main_department` values (existing Studio vocabulary). */
export const STORE_RGS = "ready_goods_store";
export const STORE_PACKING_ASSEMBLY = "packing_assembly";

export type SoftLockedKey =
  | "main_department"
  | "gst_rate"
  | "dietary_type"
  | "primary_pack_presets"
  | "carton_mapping";

export type ArchetypeDefaults = {
  main_department: string;
  gst_rate: string | null;
  dietary_type: string | null;
  /** Primary pack presets offered by the archetype. */
  primary_pack_presets: readonly string[];
  /** Fixed 1-to-1 pack → cartons mapping (loose/countable only). */
  carton_mapping: Readonly<Record<string, number>> | null;
  /** Separate Carton Fitment selector instead of a fixed mapping. */
  carton_fitment_selector: boolean;
  /** GST chips (packaging only). */
  gst_chips: readonly number[] | null;
  /** Multi-select storage modes with per-state specs + pack_code (semi-processed only). */
  multi_storage_modes: boolean;
  /** Hamper-only authoring: contents list, BOM table, billing summary. */
  hamper_authoring: boolean;
  /** Packaging is non-edible and sold on quotation (cost + GST kept separate). */
  non_edible: boolean;
};

const BASE: ArchetypeDefaults = {
  main_department: STORE_RGS,
  gst_rate: "5",
  dietary_type: null,
  primary_pack_presets: [],
  carton_mapping: null,
  carton_fitment_selector: false,
  gst_chips: null,
  multi_storage_modes: false,
  hamper_authoring: false,
  non_edible: false,
};

const DEFAULTS_BY_ARCHETYPE = new Map<ProductArchetype, ArchetypeDefaults>(
  Object.entries({
    loose_countable: {
      ...BASE,
      dietary_type: "vegetarian",
      primary_pack_presets: ["111", "666", "888"],
      carton_mapping: { "111": 4, "666": 6, "888": 10 },
    },
    nuts_dragees_mixes: {
      ...BASE,
      primary_pack_presets: ["Jar", "Pouch", "Tub", "Packet"],
      carton_fitment_selector: true,
    },
    retail_ready: {
      ...BASE,
      primary_pack_presets: ["Crystal Box", "Box", "Jar", "Pouch", "Maapet Container"],
    },
    semi_processed: { ...BASE, gst_rate: null, multi_storage_modes: true },
    packaging_decoration: {
      ...BASE,
      main_department: STORE_PACKING_ASSEMBLY,
      gst_rate: null,
      gst_chips: [5, 18, 40],
      non_edible: true,
    },
    luxury_gifting: {
      ...BASE,
      main_department: STORE_PACKING_ASSEMBLY,
      gst_rate: null,
      hamper_authoring: true,
    },
  } as Record<ProductArchetype, ArchetypeDefaults>) as [ProductArchetype, ArchetypeDefaults][],
);

export function archetypeDefaults(archetype: ProductArchetype): ArchetypeDefaults {
  return DEFAULTS_BY_ARCHETYPE.get(archetype) ?? BASE;
}

export type CascadeInput = {
  archetype: ProductArchetype;
  /** Keys the operator has explicitly unlocked and overridden. */
  overridden: ReadonlySet<SoftLockedKey>;
  /** Values the operator typed for overridden keys. */
  overrides: ReadonlyMap<SoftLockedKey, string | null>;
};

export type CascadeResult = {
  values: { main_department: string; gst_rate: string | null; dietary_type: string | null };
  /** Keys still showing the archetype default (soft-locked, with an Override affordance). */
  locked: ReadonlySet<SoftLockedKey>;
};

/** Soft-locked defaults + override: a default stays until the operator explicitly overrides it. */
export function resolveCascade({ archetype, overridden, overrides }: CascadeInput): CascadeResult {
  const d = archetypeDefaults(archetype);
  const pick = (key: SoftLockedKey, fallback: string | null) =>
    overridden.has(key) ? (overrides.get(key) ?? null) : fallback;
  const lockable: SoftLockedKey[] = ["main_department", "gst_rate", "dietary_type"];
  return {
    values: {
      main_department: pick("main_department", d.main_department) ?? d.main_department,
      gst_rate: pick("gst_rate", d.gst_rate),
      dietary_type: pick("dietary_type", d.dietary_type),
    },
    locked: new Set(lockable.filter((k) => !overridden.has(k))),
  };
}

/** Cartons per pack for the fixed loose/countable mapping; null when no fixed mapping applies. */
export function cartonCountForPack(archetype: ProductArchetype, pack: string): number | null {
  const mapping = archetypeDefaults(archetype).carton_mapping;
  if (!mapping) return null;
  return Object.hasOwn(mapping, pack) ? mapping[pack] : null;
}
