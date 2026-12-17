import { supabase } from "@/integrations/supabase/client";
import { type ContractResult, classifyContractError } from "./contractClient";
import type { BillingMode } from "./hamperGst";

export type BuilderFields = {
  usageScope: "sellable" | "internal_only";
  orderMoqValue: string;
  orderMoqUom: string;
  dispatchMinQty: string;
  dispatchMinUom: string;
  kgPerPrimaryPack: string;
  grossWeightPerPackKg: string;
  grossCartonWeightKg: string;
  grossCartonOverridden: boolean;
  storageModes: string[];
  dietaryType: string | null;
  cartonFitmentId: string | null;
  hamperBillingMode: BillingMode;
};

/** Independently saved groups. Only groups the operator touched are written. */
export type BuilderGroup =
  | "usage_scope"
  | "order_moq"
  | "dispatch_min"
  | "kg_per_primary_pack"
  | "gross_weight_per_pack"
  | "gross_carton"
  | "storage_modes"
  | "dietary_type"
  | "carton_fitment"
  | "hamper_billing_mode";

type Parsed = { blank: boolean; invalid: boolean; value: number | null };

function parse(raw: string): Parsed {
  const t = raw.trim();
  if (!t) return { blank: true, invalid: false, value: null };
  const n = Number(t);
  return Number.isFinite(n)
    ? { blank: false, invalid: false, value: n }
    : { blank: false, invalid: true, value: null };
}

export type PayloadResult =
  | { ok: true; payload: Record<string, unknown> }
  | { ok: false; errors: string[] };

/**
 * Build the `products` column payload for Core contract v1. Mirrors Core's CHECKs
 * (value+UOM pairs, positive weights, storage mode set) so errors surface in the form.
 * With `touched`, only those groups are included, so untouched stored values are never
 * overwritten; without it every group is included.
 */
export function buildProductColumnsPayload(
  f: BuilderFields,
  touched?: ReadonlySet<BuilderGroup>,
): PayloadResult {
  const errors: string[] = [];
  const want = (g: BuilderGroup) => touched === undefined || touched.has(g);
  const payload: Record<string, unknown> = {};

  const positive = (raw: string, label: string): number | null => {
    const p = parse(raw);
    if (p.invalid) errors.push(`${label}: enter a number.`);
    else if (p.value !== null && !(p.value > 0)) errors.push(`${label} must be greater than 0.`);
    return p.value;
  };
  const pair = (value: string, uom: string, label: string) => {
    const p = parse(value);
    const u = uom.trim();
    if (p.invalid) errors.push(`${label}: enter a number.`);
    if (!p.invalid && p.blank !== (u === ""))
      errors.push(`${label}: enter both a quantity and a UOM, or neither.`);
    if (p.value !== null && !(p.value > 0))
      errors.push(`${label}: quantity must be greater than 0.`);
    return { v: p.value, u: u || null };
  };

  if (want("usage_scope")) payload.usage_scope = f.usageScope;
  if (want("order_moq")) {
    const m = pair(f.orderMoqValue, f.orderMoqUom, "Order MOQ");
    payload.order_moq_value = m.v;
    payload.order_moq_uom = m.u;
  }
  if (want("dispatch_min")) {
    const d = pair(f.dispatchMinQty, f.dispatchMinUom, "Dispatch / shipping minimum");
    payload.dispatch_min_qty = d.v;
    payload.dispatch_min_uom = d.u;
  }
  if (want("kg_per_primary_pack"))
    payload.kg_per_primary_pack = positive(f.kgPerPrimaryPack, "Net weight per primary pack");
  if (want("gross_weight_per_pack"))
    payload.gross_weight_per_pack_kg = positive(f.grossWeightPerPackKg, "Gross weight per pack");
  if (want("gross_carton")) {
    payload.gross_carton_weight_overridden = f.grossCartonOverridden;
    if (f.grossCartonOverridden) {
      const g = parse(f.grossCartonWeightKg);
      if (g.blank || g.invalid)
        errors.push("Gross carton weight: enter a number, or turn off the override.");
      else if (!((g.value ?? 0) > 0)) errors.push("Gross carton weight must be greater than 0.");
      payload.gross_carton_weight_kg = g.value;
    }
    // Not overridden: Core computes it, so the column is never sent.
  }
  if (want("storage_modes")) {
    if (f.storageModes.length < 1) errors.push("Choose at least one storage mode.");
    payload.storage_modes = f.storageModes;
  }
  if (want("dietary_type")) payload.dietary_type = f.dietaryType;
  if (want("carton_fitment")) payload.carton_fitment_id = f.cartonFitmentId;
  if (want("hamper_billing_mode")) payload.hamper_billing_mode = f.hamperBillingMode;

  return errors.length ? { ok: false, errors } : { ok: true, payload };
}

type Client = {
  from: (t: string) => {
    update: (v: Record<string, unknown>) => {
      eq: (
        k: string,
        v: string,
      ) => {
        select: (c: string) => PromiseLike<{
          data: unknown[] | null;
          error: { message: string; code?: string } | null;
        }>;
      };
    };
    select: (c: string) => {
      eq: (
        k: string,
        v: string,
      ) => {
        maybeSingle: () => PromiseLike<{
          data: Record<string, unknown> | null;
          error: { message: string; code?: string } | null;
        }>;
      };
    };
  };
};

/**
 * Direct master write. Contributors who can only submit drafts are blocked: Core has not yet
 * extended `catalogue_approve_product_draft_atomic_v1` for these columns (Core PR #726 notes).
 * A write that matches no row (deleted, or hidden by policy) is reported as a failure.
 */
export async function saveBuilderColumns(
  productId: string,
  payload: Record<string, unknown>,
): Promise<ContractResult<null>> {
  const { data, error } = await (supabase as unknown as Client)
    .from("products")
    .update(payload)
    .eq("id", productId)
    .select("id");
  if (error) return { ok: false, ...classifyContractError(error) };
  if (!data || data.length === 0) {
    return {
      ok: false,
      code: "forbidden",
      message: "Nothing was saved: the product was not found or your role cannot edit it.",
    };
  }
  return { ok: true, data: null };
}

const LOAD_COLUMNS = [
  "usage_scope",
  "order_moq_value",
  "order_moq_uom",
  "dispatch_min_qty",
  "dispatch_min_uom",
  "kg_per_primary_pack",
  "gross_weight_per_pack_kg",
  "gross_carton_weight_kg",
  "gross_carton_weight_overridden",
  "storage_modes",
  "dietary_type",
  "carton_fitment_id",
  "hamper_billing_mode",
].join(",");

const text = (v: unknown): string => (v === null || v === undefined ? "" : String(v));

/** Stored values for an existing product, so the panel starts from what is saved. */
export async function loadBuilderFields(productId: string): Promise<ContractResult<BuilderFields>> {
  const { data, error } = await (supabase as unknown as Client)
    .from("products")
    .select(LOAD_COLUMNS)
    .eq("id", productId)
    .maybeSingle();
  if (error) return { ok: false, ...classifyContractError(error) };
  if (!data) return { ok: false, code: "error", message: "Product not found." };
  const modes = Array.isArray(data.storage_modes) ? (data.storage_modes as string[]) : ["ambient"];
  return {
    ok: true,
    data: {
      usageScope: data.usage_scope === "internal_only" ? "internal_only" : "sellable",
      orderMoqValue: text(data.order_moq_value),
      orderMoqUom: text(data.order_moq_uom),
      dispatchMinQty: text(data.dispatch_min_qty),
      dispatchMinUom: text(data.dispatch_min_uom),
      kgPerPrimaryPack: text(data.kg_per_primary_pack),
      grossWeightPerPackKg: text(data.gross_weight_per_pack_kg),
      grossCartonWeightKg: text(data.gross_carton_weight_kg),
      grossCartonOverridden: data.gross_carton_weight_overridden === true,
      storageModes: modes.length ? modes : ["ambient"],
      dietaryType: typeof data.dietary_type === "string" ? data.dietary_type : null,
      cartonFitmentId: typeof data.carton_fitment_id === "string" ? data.carton_fitment_id : null,
      hamperBillingMode:
        data.hamper_billing_mode === "combined_single_line"
          ? "combined_single_line"
          : "itemized_by_gst",
    },
  };
}
