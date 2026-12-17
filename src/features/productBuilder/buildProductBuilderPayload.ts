import {
  BOM_GST_RATES,
  type BomBuilderRowFlags,
  DIETARY_TYPES,
  EXPORT_MATERIAL_FLAGS,
  HAMPER_BILLING_MODES,
  MEDIA_AUDIENCES,
  MEDIA_SLOT_TYPES,
  type MediaAudience,
  type MediaSlotType,
  type ProductBuilderForm,
  STORAGE_MODES,
  type StorageMode,
  USAGE_SCOPES,
} from "./contract";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function text(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  // Zero-NA: placeholder strings are never persisted as data.
  if (!trimmed || /^(n\/?a|na|none|null|-|—)$/i.test(trimmed)) return undefined;
  return trimmed;
}

function positive(value: unknown, label: string): number | undefined {
  const raw = text(value);
  if (raw === undefined) return undefined;
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) throw new Error(`${label} must be a positive number.`);
  return n;
}

function oneOf<T extends string>(
  value: unknown,
  allowed: readonly T[],
  label: string,
): T | undefined {
  const raw = text(value);
  if (raw === undefined) return undefined;
  if (!(allowed as readonly string[]).includes(raw))
    throw new Error(`${label} is not a supported value.`);
  return raw as T;
}

function pair(
  valueLabel: string,
  uomLabel: string,
  value: number | undefined,
  uom: string | undefined,
): void {
  if ((value === undefined) !== (uom === undefined)) {
    throw new Error(`${valueLabel} and ${uomLabel} must be entered together.`);
  }
}

/**
 * Build the optional `product_builder` object for `p_payload` of
 * `submit_catalogue_product_draft_v1`. Returns `null` when nothing was entered so existing
 * draft payloads stay byte-identical. Throws on values Core's CHECK constraints would reject.
 */
export function buildProductBuilderPayload(
  form: ProductBuilderForm,
): Record<string, unknown> | null {
  const out: Record<string, unknown> = {};

  const usage = oneOf(form.usage_scope, USAGE_SCOPES, "Usage scope");
  if (usage) out.usage_scope = usage;

  const modes = (form.storage_modes ?? []).map((m) => oneOf(m, STORAGE_MODES, "Storage mode"));
  const uniqueModes = [...new Set(modes.filter((m): m is StorageMode => m !== undefined))];
  if (uniqueModes.length) out.storage_modes = uniqueModes;

  const specs = (form.storage_specs ?? []).flatMap((spec) => {
    const mode = oneOf(spec.mode, STORAGE_MODES, "Storage spec mode");
    if (!mode) return [];
    if (!uniqueModes.includes(mode)) {
      throw new Error(`Storage details for ${mode} need ${mode} enabled as a storage mode.`);
    }
    const shelf = positive(spec.shelf_life_days, "Shelf life");
    const tMin = text(spec.temp_min_c) === undefined ? undefined : Number(spec.temp_min_c);
    const tMax = text(spec.temp_max_c) === undefined ? undefined : Number(spec.temp_max_c);
    if (
      (tMin !== undefined && !Number.isFinite(tMin)) ||
      (tMax !== undefined && !Number.isFinite(tMax))
    ) {
      throw new Error("Temperature range must be numeric.");
    }
    if (tMin !== undefined && tMax !== undefined && tMin > tMax) {
      throw new Error("Minimum temperature cannot exceed the maximum.");
    }
    const handling = text(spec.handling_instructions);
    if (shelf === undefined && tMin === undefined && tMax === undefined && !handling) return [];
    return [
      {
        mode,
        ...(shelf !== undefined ? { shelf_life_days: Math.trunc(shelf) } : {}),
        ...(tMin !== undefined ? { temp_min_c: tMin } : {}),
        ...(tMax !== undefined ? { temp_max_c: tMax } : {}),
        ...(handling ? { handling_instructions: handling } : {}),
      },
    ];
  });
  if (specs.length) out.storage_specs = specs;

  const diet = oneOf(form.dietary_type, DIETARY_TYPES, "Dietary type");
  if (diet) out.dietary_type = diet;

  const moqValue = positive(form.order_moq_value, "Order MOQ");
  const moqUom = text(form.order_moq_uom);
  pair("Order MOQ", "its unit", moqValue, moqUom);
  if (moqValue !== undefined) {
    out.order_moq_value = moqValue;
    out.order_moq_uom = moqUom;
  }

  const dispatchQty = positive(form.dispatch_min_qty, "Dispatch minimum");
  const dispatchUom = text(form.dispatch_min_uom);
  pair("Dispatch minimum", "its unit", dispatchQty, dispatchUom);
  if (dispatchQty !== undefined) {
    out.dispatch_min_qty = dispatchQty;
    out.dispatch_min_uom = dispatchUom;
  }

  const packWeight = positive(form.gross_weight_per_pack_kg, "Gross weight per pack");
  if (packWeight !== undefined) out.gross_weight_per_pack_kg = packWeight;
  const cartonWeight = positive(form.gross_carton_weight_kg, "Gross carton weight");
  // An explicit carton weight is an override in Core; omit it to keep the computed value.
  if (cartonWeight !== undefined) out.gross_carton_weight_kg = cartonWeight;

  const billing = oneOf(form.hamper_billing_mode, HAMPER_BILLING_MODES, "Hamper billing mode");
  if (billing) out.hamper_billing_mode = billing;

  const fitmentId = text(form.carton_fitment_id);
  const fitmentCode = text(form.carton_fitment_code);
  if (fitmentId && !UUID_RE.test(fitmentId))
    throw new Error("Carton fitment id is not a valid id.");
  if (fitmentId) out.carton_fitment_id = fitmentId;
  else if (fitmentCode) out.carton_fitment_code = fitmentCode;

  return Object.keys(out).length ? out : null;
}

/** Add `product_builder` to a grouped draft payload only when something was entered. */
export function withProductBuilder(
  payload: Record<string, unknown>,
  form: ProductBuilderForm | null | undefined,
): Record<string, unknown> {
  if (!form) return payload;
  const productBuilder = buildProductBuilderPayload(form);
  return productBuilder ? { ...payload, product_builder: productBuilder } : payload;
}

/** `audience` / `slot_type` keys for a catalogue_media_submissions payload. */
export function buildMediaAudiencePayload(input: { audience?: string; slot_type?: string }): {
  audience?: MediaAudience;
  slot_type?: MediaSlotType;
} {
  const audience = oneOf(input.audience, MEDIA_AUDIENCES, "Media audience");
  const slot = oneOf(input.slot_type, MEDIA_SLOT_TYPES, "Media slot");
  return { ...(audience ? { audience } : {}), ...(slot ? { slot_type: slot } : {}) };
}

/**
 * Columns for a direct product_bom write (existing "Staff manage product_bom" policy).
 * Only fields the operator filled are returned so existing rows are never blanked.
 */
export function buildBomBuilderColumns(flags: BomBuilderRowFlags): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const net = positive(flags.net_content_weight_kg, "Net content weight");
  if (net !== undefined) out.net_content_weight_kg = net;
  if (typeof flags.must_be_premade === "boolean") out.must_be_premade = flags.must_be_premade;
  if (typeof flags.is_primary_food_pack === "boolean")
    out.is_primary_food_pack = flags.is_primary_food_pack;
  const exportFlag = oneOf(
    flags.export_material_flag,
    EXPORT_MATERIAL_FLAGS,
    "Export material flag",
  );
  if (exportFlag) out.export_material_flag = exportFlag;
  const hsn = text(flags.tax_hsn_override);
  if (hsn) {
    if (!/^\d{4,8}$/.test(hsn)) throw new Error("HSN override must be 4 to 8 digits.");
    out.tax_hsn_override = hsn;
  }
  const rateRaw = text(flags.tax_gst_rate_override);
  if (rateRaw !== undefined) {
    const rate = Number(rateRaw);
    if (!(BOM_GST_RATES as readonly number[]).includes(rate)) {
      throw new Error(`GST override must be one of ${BOM_GST_RATES.join(", ")}%.`);
    }
    out.tax_gst_rate_override = rate;
  }
  return out;
}
