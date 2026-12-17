/**
 * Product Builder write contract — mirrors Core #726 + #727 (merge f001f05).
 * Studio only submits drafts; Core owns every table, constraint and approval.
 */
export const USAGE_SCOPES = ["sellable", "internal_only"] as const;
export type UsageScope = (typeof USAGE_SCOPES)[number];

export const STORAGE_MODES = ["ambient", "chilled", "frozen"] as const;
export type StorageMode = (typeof STORAGE_MODES)[number];

export const DIETARY_TYPES = ["vegetarian", "vegan", "contains_egg", "non_vegetarian"] as const;
export type DietaryType = (typeof DIETARY_TYPES)[number];

export const HAMPER_BILLING_MODES = ["itemized_by_gst", "combined_single_line"] as const;
export type HamperBillingMode = (typeof HAMPER_BILLING_MODES)[number];

export const MEDIA_AUDIENCES = ["consumer_catalogue", "b2b_portal", "internal_only"] as const;
export type MediaAudience = (typeof MEDIA_AUDIENCES)[number];

export const MEDIA_SLOT_TYPES = [
  "bateel_hero",
  "b2b_descriptive",
  "label_proof",
  "vendor_quote",
] as const;
export type MediaSlotType = (typeof MEDIA_SLOT_TYPES)[number];

export const EXPORT_MATERIAL_FLAGS = ["standard", "live_plant", "artificial_faux"] as const;
export type ExportMaterialFlag = (typeof EXPORT_MATERIAL_FLAGS)[number];

/** GST slabs Core accepts for a BOM tax override (product_bom_tax_gst_rate_override_check). */
export const BOM_GST_RATES = [0, 0.25, 3, 5, 12, 18, 28] as const;

export const TAXONOMY_KINDS = [
  "primary_pack_type",
  "outer_carton_type",
  "carton_fitment",
  "pack_code",
  "pack_uom",
  "category",
  "subcategory",
] as const;
export type TaxonomyKind = (typeof TAXONOMY_KINDS)[number];

export type StorageSpec = {
  mode: StorageMode;
  shelf_life_days?: number | null;
  temp_min_c?: number | null;
  temp_max_c?: number | null;
  handling_instructions?: string | null;
};

/** Operator-facing form state. Empty strings mean "not provided" — never "N/A". */
export type ProductBuilderForm = {
  usage_scope?: UsageScope | "";
  storage_modes?: StorageMode[];
  storage_specs?: Array<{
    mode: StorageMode;
    shelf_life_days?: string;
    temp_min_c?: string;
    temp_max_c?: string;
    handling_instructions?: string;
  }>;
  dietary_type?: DietaryType | "";
  order_moq_value?: string;
  order_moq_uom?: string;
  dispatch_min_qty?: string;
  dispatch_min_uom?: string;
  gross_weight_per_pack_kg?: string;
  gross_carton_weight_kg?: string;
  hamper_billing_mode?: HamperBillingMode | "";
  carton_fitment_id?: string;
  carton_fitment_code?: string;
};

export type BomBuilderRowFlags = {
  net_content_weight_kg?: string;
  must_be_premade?: boolean;
  is_primary_food_pack?: boolean;
  export_material_flag?: ExportMaterialFlag | "";
  tax_hsn_override?: string;
  tax_gst_rate_override?: string;
};
