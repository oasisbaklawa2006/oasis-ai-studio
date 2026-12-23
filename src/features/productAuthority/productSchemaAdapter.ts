/**
 * Canonical products-table column allowlist (Studio schema + documented Central compat).
 * Source: src/integrations/supabase/types.ts products Insert + live Central compat columns.
 */

import {
  cartonCbm,
  composeCartonDimensionsText,
  parseCartonDimensionsText,
} from "@/features/productAuthority/cartonDimensions";
import {
  CENTRAL_COMPAT_PRODUCT_COLUMNS,
  isLiveProductsBlockedColumn,
  LIVE_PRODUCTS_EXCLUDED_COLUMNS,
  LIVE_PRODUCTS_PRICING_BASIS_FORM_KEYS,
  LIVE_PRODUCTS_PRICING_EXCLUDED_COLUMNS,
  LIVE_PRODUCTS_PRICING_FORM_KEYS,
} from "@/features/productAuthority/liveProductsSchema";
import { isV12FamilyKey } from "@/features/productAuthority/productFamilies";
import {
  deriveCbmFromCm,
  formatDimensionsCmText,
  resolveProductDimensionsCmText,
} from "@/features/productAuthority/shippingDimensions";
import { enrichPackFormFromDbRow } from "@/features/productTruth/packagingHierarchyCanonical";
import { palletMetadataProductsPayload } from "@/features/productTruth/palletMetadataAuthority";
import {
  factualCompositionFromDbRow,
  factualCompositionToDbPayload,
} from "@/features/productTruth/productFactualCompositionCanonical";
import type { Database } from "@/integrations/supabase/types";
import { formatSupabaseDiagnostic } from "@/lib/supabase/diagnostics";
import {
  composeOperationalNotesEmbeds,
  splitOperationalNotesEmbeds,
} from "./operationalNotesCompose";

export {
  CHANNEL_PRICING_BASIS_FORM_FIELD_KEYS,
  CHANNEL_PRICING_FORM_FIELD_KEYS,
  extractChannelPricingFromForm,
  isChannelPricingFormField,
  isPriceBasisFormField,
  isProductsPricingOrBasisField,
} from "@/features/productAuthority/channelPricingMapper";
export {
  CENTRAL_COMPAT_PRODUCT_COLUMNS,
  isLiveProductsBlockedColumn,
  LIVE_PRODUCTS_EXCLUDED_COLUMNS,
  LIVE_PRODUCTS_PRICING_BASIS_FORM_KEYS,
  LIVE_PRODUCTS_PRICING_EXCLUDED_COLUMNS,
  LIVE_PRODUCTS_PRICING_FORM_KEYS,
};

export type ProductsInsert = Database["public"]["Tables"]["products"]["Insert"];
export type ProductsRow = Database["public"]["Tables"]["products"]["Row"];

/** Candidate product fields recognized by Studio; live write filtering/mapping is applied below. */
const PRODUCTS_INSERT_ALLOWLIST_OBJECT = {
  allergen_warnings: true,
  b2b_uom: true,
  basis_product_id: true,
  bom_required: true,
  carton_dimensions_cm: true,
  carton_logic: true,
  carton_qty: true,
  carton_uom: true,
  category: true,
  category_code: true,
  cbm: true,
  color_finish_notes: true,
  created_at: true,
  currency: true,
  customization_allowed: true,
  customization_caution: true,
  customization_note: true,
  description: true,
  dimension_h_cm: true,
  dimension_l_cm: true,
  dimension_w_cm: true,
  division_code: true,
  external_reference_code: true,
  fixed_carton_required: true,
  frozen_shelf_life_days: true,
  gross_weight_g: true,
  gross_weight_kg: true,
  gst_rate: true,
  hero_image_url: true,
  hsn_code: true,
  id: true,
  ingredients: true,
  increment_uom: true,
  increment_value: true,
  is_active: true,
  is_catalogue_ready: true,
  is_sample: true,
  label_status: true,
  legacy_sku: true,
  barcode_sku: true,
  main_department: true,
  master_carton_qty: true,
  master_carton_uom: true,
  material_type: true,
  media_status: true,
  moq_rule_type: true,
  moq_text: true,
  moq_uom: true,
  moq_value: true,
  mrp: true,
  net_weight_g: true,
  nutrition_facts: true,
  operational_notes: true,
  pack_size: true,
  packs_per_master_carton: true,
  packaging_code: true,
  pcs_per_carton: true,
  pcs_per_pack: true,
  post_processing_shelf_life_days: true,
  pricing_notes: true,
  primary_uom: true,
  private_label_allowed: true,
  private_label_cost_per_unit: true,
  private_label_moq: true,
  private_label_moq_uom: true,
  private_label_upfront_cost: true,
  product_class: true,
  product_dimensions_cm: true,
  product_name: true,
  product_type: true,
  production_department: true,
  retail_uom: true,
  serial_no: true,
  shelf_life_days: true,
  short_description: true,
  short_name: true,
  sku: true,
  sku_locked: true,
  storage_instructions: true,
  subcategory: true,
  subcategory_code: true,
  temperature_requirement: true,
  thawing_instruction: true,
  unit_conversion_note: true,
} satisfies Partial<Record<keyof ProductsInsert, true>>;

export const PRODUCTS_INSERT_ALLOWLIST: ReadonlySet<string> = new Set(
  Object.keys(PRODUCTS_INSERT_ALLOWLIST_OBJECT),
);

export const LIVE_PRODUCTS_WRITE_ALLOWLIST: ReadonlySet<string> = new Set([
  ...[...PRODUCTS_INSERT_ALLOWLIST].filter((key) => !isLiveProductsBlockedColumn(key)),
  ...CENTRAL_COMPAT_PRODUCT_COLUMNS,
]);

/** @deprecated Use LIVE_PRODUCTS_WRITE_ALLOWLIST — strict live products contract. */
export const PRODUCTS_WRITE_ALLOWLIST: ReadonlySet<string> = LIVE_PRODUCTS_WRITE_ALLOWLIST;

export type ProductSaveValidation = {
  ok: boolean;
  missing: string[];
  stripped: string[];
};

const NUMERIC_DB_FIELDS = new Set([
  "grams_per_piece",
  "pcs_per_kg",
  "weight_per_pc_grams",
  "avg_qty_per_tray_g",
  "carton_qty",
  "cbm",
  "dimension_h_cm",
  "dimension_l_cm",
  "dimension_w_cm",
  "grammage_g",
  "gross_weight_g",
  "gross_weight_kg",
  "gst_rate",
  "increment_value",
  "master_carton_qty",
  "moq_value",
  "packs_per_master_carton",
  "net_weight_g",
  "pcs_per_carton",
  "pcs_per_pack",
  "private_label_cost_per_unit",
  "private_label_moq",
  "private_label_upfront_cost",
  "qty_per_carton_kg",
  "serial_no",
  "shelf_life_days",
  "lead_time_days",
  "frozen_shelf_life_days",
  "post_processing_shelf_life_days",
  "source_page",
  "sku_version",
]);

const BOOLEAN_DB_FIELDS = new Set([
  "bom_required",
  "customization_allowed",
  "fixed_carton_required",
  "is_active",
  "is_catalogue_ready",
  "is_sample",
  "private_label_allowed",
  "sku_locked",
]);

function toBlank(v: unknown): string {
  return v == null ? "" : String(v);
}

function hasTextValue(v: unknown): boolean {
  return v != null && String(v).trim().length > 0;
}

/** True when structured L/W/H controls were hydrated or edited (including cleared to ""). */
function isStructuredDimensionTouched(...fields: unknown[]): boolean {
  return fields.some(
    (v) => v === "" || hasTextValue(v) || (typeof v === "number" && Number.isFinite(v)),
  );
}

function toNum(v: unknown): number | null {
  if (v === "" || v == null) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function toBool(v: unknown, fallback = false): boolean {
  if (typeof v === "boolean") return v;
  if (v === "true" || v === 1 || v === "1") return true;
  if (v === "false" || v === 0 || v === "0") return false;
  return fallback;
}

/** Central legacy `products.name` (NOT NULL on live DB) — never send null. */
export function resolveCentralLegacyProductName(fields: {
  product_name?: unknown;
  short_name?: unknown;
  sku?: unknown;
  name?: unknown;
}): string {
  const fromName = String(fields.name ?? "").trim();
  if (fromName) return fromName;

  const fromProductName = String(fields.product_name ?? "").trim();
  if (fromProductName) return fromProductName;

  const fromShort = String(fields.short_name ?? "").trim();
  if (fromShort) return fromShort;

  const fromSku = String(fields.sku ?? "").trim();
  if (fromSku) return fromSku;

  return "Untitled Product";
}

/** @deprecated Use resolveProductDimensionsCmText from shippingDimensions.ts */
export function buildDimensionsText(form: Record<string, unknown>): string | null {
  return resolveProductDimensionsCmText(form);
}

function isPricingLeakKey(key: string): boolean {
  return isLiveProductsBlockedColumn(key);
}

/** Strict allowlist sanitizer — only confirmed live products columns survive. */
export function sanitizeLiveProductsPayload(payload: Record<string, unknown>): {
  payload: Record<string, unknown>;
  stripped: string[];
} {
  const stripped: string[] = [];
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(payload)) {
    if (LIVE_PRODUCTS_WRITE_ALLOWLIST.has(key)) {
      out[key] = value;
    } else {
      stripped.push(key);
    }
  }
  return { payload: out, stripped };
}

/** Strip keys not in live products write allowlist. */
export function stripUnknownProductFields(payload: Record<string, unknown>): {
  payload: Record<string, unknown>;
  stripped: string[];
} {
  return sanitizeLiveProductsPayload(payload);
}

/** Detect channel pricing keys that must not be written to products. */
export function findPricingLeaksInProductPayload(payload: Record<string, unknown>): string[] {
  return Object.keys(payload).filter(isPricingLeakKey);
}

export function validateProductSavePayload(
  payload: Record<string, unknown>,
  mode: "create" | "update" = "create",
): ProductSaveValidation {
  const missing: string[] = [];
  const hasDisplayName =
    String(payload.product_name ?? "").trim() || String(payload.name ?? "").trim();
  if (!hasDisplayName) {
    missing.push("product_name");
  }
  if (mode === "create") {
    if (!payload.sku || !String(payload.sku).trim()) missing.push("sku");
  }
  if (payload.main_department === "ready_goods_store" && !payload.production_department) {
    missing.push("production_department");
  }
  return { ok: missing.length === 0, missing, stripped: [] };
}

export function productSaveValidationMessage(validation: ProductSaveValidation): string {
  if (
    !validation.ok &&
    validation.missing.length === 1 &&
    validation.missing[0] === "product_name"
  ) {
    return "Product name is required.";
  }
  if (!validation.ok) {
    return `Missing required fields: ${validation.missing.join(", ")}`;
  }
  return "";
}

export function formatProductSaveError(error: unknown): string {
  return formatSupabaseDiagnostic(error, "Product save");
}

/**
 * UI form → products row (Studio canonical columns only).
 * Product composition text fields map to Core `products` columns (approval-gated).
 * UI `nutritional_info` writes to `nutrition_facts` (Central compat column).
 */
export function formToDbProductPayload(form: Record<string, unknown>): Record<string, unknown> {
  const hero = (form.hero_image_url as string) ?? null;
  const structuredText = formatDimensionsCmText(
    form.dimension_l_cm,
    form.dimension_w_cm,
    form.dimension_h_cm,
  );
  const derivedCbm = deriveCbmFromCm(form.dimension_l_cm, form.dimension_w_cm, form.dimension_h_cm);
  const structuredTouched = isStructuredDimensionTouched(
    form.dimension_l_cm,
    form.dimension_w_cm,
    form.dimension_h_cm,
  );

  const productDims = structuredTouched ? structuredText : resolveProductDimensionsCmText(form);

  // Shipping-carton dimensions are independent of consumer product dimensions: product
  // L/W/H never populate `carton_dimensions_cm`. When the editor supplies structured carton
  // fields they are authoritative; otherwise the stored carton text is preserved untouched.
  const hasStructuredCartonFields =
    "carton_l_cm" in form || "carton_w_cm" in form || "carton_h_cm" in form;
  const cartonStructured = composeCartonDimensionsText({
    l: String(form.carton_l_cm ?? ""),
    w: String(form.carton_w_cm ?? ""),
    h: String(form.carton_h_cm ?? ""),
  });
  const cartonDims = hasStructuredCartonFields
    ? cartonStructured || null
    : hasTextValue(form.carton_dimensions_cm)
      ? String(form.carton_dimensions_cm)
      : null;
  const cartonCbmValue = hasStructuredCartonFields
    ? cartonCbm({
        l: String(form.carton_l_cm ?? ""),
        w: String(form.carton_w_cm ?? ""),
        h: String(form.carton_h_cm ?? ""),
      })
    : null;

  // Carton CBM is independent of product volume.
  // - Structured carton fields decide it: complete → computed, partial → null.
  // - All carton fields blank: if a carton size WAS stored it has just been cleared, so its CBM
  //   goes too; if none was ever stored, the stored CBM is left as it was.
  // - No structured fields but stored carton text (unparseable legacy text): keep the stored CBM.
  // - Otherwise (callers without carton fields) the earlier product-dimension behaviour applies.
  const anyCartonInput = [form.carton_l_cm, form.carton_w_cm, form.carton_h_cm].some(
    (value) => String(value ?? "").trim() !== "",
  );
  const storedCartonText = hasTextValue(form.carton_dimensions_cm);
  const cbm = hasStructuredCartonFields
    ? (cartonCbmValue ?? (anyCartonInput ? null : storedCartonText ? null : toNum(form.cbm)))
    : storedCartonText
      ? toNum(form.cbm)
      : structuredTouched
        ? derivedCbm
        : toNum(form.cbm);

  const centralLegacyName = resolveCentralLegacyProductName({
    product_name: form.product_name,
    short_name: form.short_name,
    sku: form.sku,
    name: form.name,
  });

  const raw: Record<string, unknown> = {
    product_name: form.product_name ?? null,
    name: centralLegacyName,
    short_name: form.short_name ?? null,
    category: form.category ?? null,
    subcategory: form.subcategory ?? null,
    product_type: form.product_type ?? form.product_family ?? null,
    product_class: form.product_class ?? null,
    description: form.description ?? form.short_description ?? null,
    short_description: form.short_description ?? null,
    pack_size: form.pack_size ?? null,
    net_weight_g: toNum(form.net_weight_g),
    gross_weight_g: toNum(form.gross_weight_g),
    ...factualCompositionToDbPayload(form),
    lead_time_days: toNum(form.lead_time_days),
    fssai_licence_number: form.fssai_licence_number ?? null,
    country_of_origin: form.country_of_origin ?? null,
    label_manufacturer_details: form.label_manufacturer_details ?? null,
    hsn_code: form.hsn_code ?? null,
    gst_rate: toNum(form.gst_rate),
    currency: form.currency ?? "INR",
    hero_image_url: hero,
    image_url: hero,
    is_active: toBool(form.is_active, true),
    is_catalogue_ready: toBool(form.is_catalogue_ready, false),
    sku: form.sku ?? null,
    sku_locked: toBool(form.sku_locked, true),
    sku_generated_at: form.sku_generated_at ?? null,
    legacy_sku: form.legacy_sku ?? null,
    // barcode_sku must only be set by callers that already invoked Core claim authority
    // (Fast Create direct path). Never promote intake_barcode here — Full Editor and other
    // save paths must not bypass catalogue_claim_intake_barcode.
    barcode_sku: form.barcode_sku ?? null,
    division_code: form.division_code ?? null,
    category_code: form.category_code ?? null,
    subcategory_code: form.subcategory_code ?? null,
    packaging_code: form.packaging_code ?? null,
    serial_no: toNum(form.serial_no),
    main_department: form.main_department ?? null,
    production_department:
      form.main_department === "ready_goods_store" ? (form.production_department ?? null) : null,
    primary_uom: form.primary_uom || form.b2b_uom || form.retail_uom || null,
    b2b_uom: form.b2b_uom ?? form.primary_uom ?? null,
    retail_uom: form.retail_uom ?? form.primary_uom ?? null,
    unit_conversion_note: form.unit_conversion_note ?? null,
    moq_rule_type: form.moq_rule_type ?? null,
    moq_value: toNum(form.moq_value),
    moq_uom: form.moq_uom ?? null,
    moq_text: form.moq_text ?? null,
    increment_value: toNum(form.increment_value),
    increment_uom: form.increment_uom ?? null,
    fixed_carton_required: toBool(form.fixed_carton_required, false),
    carton_qty: toNum(form.carton_qty),
    carton_uom: form.carton_uom ?? null,
    master_carton_qty: toNum(form.master_carton_qty),
    master_carton_uom: form.master_carton_uom ?? null,
    packs_per_master_carton: toNum(form.packs_per_master_carton),
    ...palletMetadataProductsPayload(form),
    dimension_l_cm: toNum(form.dimension_l_cm),
    dimension_w_cm: toNum(form.dimension_w_cm),
    dimension_h_cm: toNum(form.dimension_h_cm),
    product_dimensions_cm: productDims,
    carton_dimensions_cm: cartonDims,
    cbm,
    grams_per_piece: toNum(form.approximate_piece_weight_g),
    pcs_per_kg:
      toNum(form.pieces_per_kg) ??
      (form.approximate_piece_weight_g
        ? Number((1000 / Number(form.approximate_piece_weight_g)).toFixed(2))
        : null),
    pcs_per_pack: toNum(form.pcs_per_pack),
    pcs_per_carton: toNum(form.pcs_per_carton),
    private_label_allowed: toBool(form.private_label_allowed, false),
    private_label_moq: toNum(form.private_label_moq),
    private_label_moq_uom: form.private_label_moq_uom ?? null,
    private_label_cost_per_unit: toNum(form.private_label_cost_per_unit),
    private_label_upfront_cost: toNum(form.private_label_upfront_cost),
    customization_allowed: toBool(form.customization_allowed, false),
    customization_note: form.customization_note ?? null,
    customization_caution: form.customization_caution ?? null,
    bom_required: toBool(form.bom_required, false),
    pricing_notes: form.pricing_notes ?? null,
    operational_notes: composeOperationalNotesEmbeds({
      notes: form.operational_notes,
      classification_review: form.classification_review,
      pa_visual_sop: form.pa_visual_sop,
      sop_identity: {
        sku: form.sku,
        product_id: form.id ?? form.product_id,
      },
    }),
    ...(isV12FamilyKey(form.product_family) ? { product_family: form.product_family } : {}),
    material_type: form.material_type ?? form.material ?? null,
    color_finish_notes: form.color_finish_notes ?? null,
    label_status: form.label_status ?? null,
    media_status: form.media_status ?? null,
    carton_logic: form.carton_logic ?? null,
    external_reference_code: form.external_reference_code ?? null,
  };

  for (const key of NUMERIC_DB_FIELDS) {
    if (key in raw && raw[key] !== null && raw[key] !== undefined) {
      raw[key] = toNum(raw[key]);
    }
  }
  for (const key of BOOLEAN_DB_FIELDS) {
    if (key in raw) raw[key] = toBool(raw[key]);
  }

  Object.keys(raw).forEach((k) => {
    if (raw[k] === "") raw[k] = null;
  });

  const { payload } = sanitizeLiveProductsPayload(raw);
  return payload;
}

/**
 * Piece weight in the order Core's resolve_order_qty_to_kg reads it: a positive grams_per_piece,
 * then the legacy weight_per_pc_grams. Saves write grams_per_piece, so reading the legacy column
 * first would show a stale weight and write it back over the value Core uses.
 */
export function coreGramsPerPiece(row: Record<string, unknown>): number | null {
  for (const value of [
    row.grams_per_piece,
    row.weight_per_pc_grams,
    row.approximate_piece_weight_g,
  ]) {
    const grams = toNum(value);
    if (grams !== null && grams > 0) return grams;
  }
  return null;
}

/** DB row → UI form (reads Studio + Central legacy column names). */
export function dbRowToProductForm(
  data: Record<string, unknown>,
  empty: Record<string, unknown>,
): Record<string, unknown> {
  const weightPerPiece = coreGramsPerPiece(data);
  const hero = data.hero_image_url ?? data.image_url ?? null;

  return {
    ...empty,
    ...data,
    ...enrichPackFormFromDbRow(data),
    product_name: toBlank(data.product_name ?? data.name),
    short_name: toBlank(data.short_name),
    category: toBlank(data.category),
    subcategory: toBlank(data.subcategory ?? data.sub_category),
    product_type: toBlank(data.product_type ?? data.product_family),
    description: toBlank(data.description),
    short_description: toBlank(data.short_description),
    pack_size: toBlank(data.pack_size),
    hero_image_url: toBlank(hero),
    main_department: toBlank(data.main_department ?? data.department),
    production_department: toBlank(data.production_department),
    net_weight_g: toBlank(data.net_weight_grams ?? data.net_weight_g),
    gross_weight_g: toBlank(data.gross_weight_g ?? data.gross_weight_grams),
    lead_time_days: toBlank(data.lead_time_days),
    fssai_licence_number: toBlank(data.fssai_licence_number),
    country_of_origin: toBlank(data.country_of_origin),
    label_manufacturer_details: toBlank(data.label_manufacturer_details),
    hsn_code: toBlank(data.hsn_code),
    gst_rate: toBlank(data.gst_rate ?? data.gst_percentage),
    mrp: toBlank(data.mrp),
    b2b_price: toBlank(data.b2b_price ?? data.price_b2b ?? data.base_price),
    export_price: toBlank(data.export_price),
    sku: data.sku ?? null,
    legacy_sku: data.legacy_sku ?? data.barcode_sku ?? null,
    is_active: data.is_active ?? true,
    is_catalogue_ready: data.is_catalogue_ready ?? data.visible_in_catalog ?? false,
    primary_uom: toBlank(data.primary_uom ?? data.uom),
    b2b_uom: toBlank(data.b2b_uom ?? data.uom),
    retail_uom: toBlank(data.retail_uom ?? data.uom),
    approximate_piece_weight_g: toBlank(weightPerPiece),
    pieces_per_kg:
      data.pieces_per_kg ??
      data.pcs_per_kg ??
      (weightPerPiece ? Number((1000 / Number(weightPerPiece)).toFixed(2)) : ""),
    moq_value: toBlank(data.moq_value ?? data.moq ?? data.moq_packs),
    moq_uom: toBlank(data.moq_uom ?? data.primary_uom ?? data.uom),
    packs_per_master_carton: toBlank(data.packs_per_master_carton),
    product_class: toBlank(data.product_class),
    material_type: toBlank(data.material_type ?? data.material),
    product_dimensions_cm: toBlank(data.product_dimensions_cm ?? data.dimensions),
    dimension_l_cm: toBlank(data.dimension_l_cm),
    dimension_w_cm: toBlank(data.dimension_w_cm),
    dimension_h_cm: toBlank(data.dimension_h_cm),
    carton_dimensions_cm: toBlank(data.carton_dimensions_cm),
    ...(() => {
      const c = parseCartonDimensionsText(data.carton_dimensions_cm);
      const hasText = String(data.carton_dimensions_cm ?? "").trim() !== "";
      // Stored text that cannot be split into L/W/H (e.g. only two sizes) is kept as-is: no
      // structured fields are installed, so an unrelated save never overwrites it with blanks.
      if (hasText && !(c.l && c.w && c.h)) return {};
      return { carton_l_cm: c.l, carton_w_cm: c.w, carton_h_cm: c.h };
    })(),
    ...(() => {
      const split = splitOperationalNotesEmbeds(data.operational_notes);
      return {
        operational_notes: split.notes,
        classification_review: split.classification_review,
        pa_visual_sop: split.pa_visual_sop,
      };
    })(),
    cbm: toBlank(data.cbm),
    // Factual composition fields loaded via canonical adapter (Point 34)
    ...factualCompositionFromDbRow(data),
  };
}
