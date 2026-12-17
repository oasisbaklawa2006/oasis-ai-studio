import type { ProductArchetype } from "./archetypeCascade";

export type BuilderFieldKey =
  | "usage_scope"
  | "storage_modes"
  | "storage_specs"
  | "dietary_type"
  | "order_moq"
  | "dispatch_min"
  | "gross_weight_per_pack_kg"
  | "gross_carton_weight_kg"
  | "carton_fitment"
  | "hamper_billing_mode"
  | "hamper_bom";

/**
 * Zero-NA dynamic rendering: a field that does not apply to the archetype is not rendered at all
 * (and therefore can never be saved as "N/A"). Dietary type is hidden for non-edibles.
 */
export function visibleBuilderFields(archetype: ProductArchetype): ReadonlySet<BuilderFieldKey> {
  const base: BuilderFieldKey[] = ["usage_scope", "order_moq", "dispatch_min"];
  switch (archetype) {
    case "rgs_edible":
      return new Set([
        ...base,
        "storage_modes",
        "storage_specs",
        "dietary_type",
        "gross_weight_per_pack_kg",
        "gross_carton_weight_kg",
        "carton_fitment",
      ]);
    case "hamper":
      return new Set([
        ...base,
        "hamper_billing_mode",
        "hamper_bom",
        "carton_fitment",
        "gross_carton_weight_kg",
      ]);
    case "packaging_material":
      return new Set([...base, "gross_weight_per_pack_kg", "carton_fitment"]);
    default:
      return new Set(base);
  }
}

export function isFieldVisible(archetype: ProductArchetype, field: BuilderFieldKey): boolean {
  return visibleBuilderFields(archetype).has(field);
}
