import type { DietaryType, StorageMode, UsageScope } from "./contract";

/** Primary pack codes that imply a fixed piece count per pack (111 → 4, 666 → 6, 888 → 10). */
export const PACK_TYPE_PIECES: Readonly<Record<string, number>> = {
  "111": 4,
  "666": 6,
  "888": 10,
};

export type ProductArchetype = "rgs_edible" | "packaging_material" | "hamper" | "other";

export type ArchetypeDefaults = {
  main_department?: string;
  gst_rate?: string;
  dietary_type?: DietaryType;
  usage_scope?: UsageScope;
  storage_modes?: StorageMode[];
};

/** Edible families get the food defaults; everything else gets no guessed food values. */
export function archetypeDefaults(archetype: ProductArchetype): ArchetypeDefaults {
  switch (archetype) {
    case "rgs_edible":
      return {
        main_department: "ready_goods_store",
        gst_rate: "5",
        dietary_type: "vegetarian",
        usage_scope: "sellable",
        storage_modes: ["ambient"],
      };
    case "packaging_material":
      return { usage_scope: "internal_only" };
    default:
      return {};
  }
}

export function piecesForPackType(packType: string | null | undefined): number | null {
  const key = (packType ?? "").trim();
  return Object.hasOwn(PACK_TYPE_PIECES, key) ? PACK_TYPE_PIECES[key] : null;
}

/**
 * Apply archetype + pack-type cascades to a form patch without overwriting anything the
 * operator already entered (`current` wins). Returns only the keys that changed.
 */
export function cascadeDefaults(
  archetype: ProductArchetype,
  packType: string | null | undefined,
  current: Record<string, unknown>,
): Record<string, string | string[]> {
  const patch: Record<string, string | string[]> = {};
  const defaults = archetypeDefaults(archetype);
  for (const [key, value] of Object.entries(defaults)) {
    const existing = current[key];
    const empty =
      existing === undefined ||
      existing === null ||
      existing === "" ||
      (Array.isArray(existing) && existing.length === 0);
    if (empty && value !== undefined) patch[key] = value as string | string[];
  }
  const pieces = piecesForPackType(packType);
  if (pieces !== null) {
    const existing = current.pcs_per_pack;
    if (existing === undefined || existing === null || existing === "")
      patch.pcs_per_pack = String(pieces);
  }
  return patch;
}

/** Fast Create product line → builder archetype (unknown lines get no food/hamper assumptions). */
export function archetypeForCategoryKey(key: string | null | undefined): ProductArchetype {
  switch (key) {
    case "baklawa":
    case "dragees":
    case "dates_chocolate":
    case "fusion_sweets":
    case "nuts":
    case "ready_packs":
    case "bakery":
      return "rgs_edible";
    case "gift_hampers":
      return "hamper";
    case "packaging":
      return "packaging_material";
    default:
      return "other";
  }
}
