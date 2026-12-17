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

const num = (v: string): number | null => {
  const t = v.trim();
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
};

export type PayloadResult =
  | { ok: true; payload: Record<string, unknown> }
  | { ok: false; errors: string[] };

/**
 * Build the `products` column payload for Core contract v1. Mirrors Core's CHECKs
 * (MOQ/dispatch value+UOM pairs, positive weights, storage mode set) so errors surface in the form.
 */
export function buildProductColumnsPayload(f: BuilderFields): PayloadResult {
  const errors: string[] = [];
  const pair = (value: string, uom: string, label: string) => {
    const v = num(value);
    const u = uom.trim();
    if ((v === null) !== (u === ""))
      errors.push(`${label}: enter both a quantity and a UOM, or neither.`);
    if (v !== null && !(v > 0)) errors.push(`${label}: quantity must be greater than 0.`);
    return { v, u: u || null };
  };
  const moq = pair(f.orderMoqValue, f.orderMoqUom, "Order MOQ");
  const disp = pair(f.dispatchMinQty, f.dispatchMinUom, "Dispatch / shipping minimum");
  const positive = (value: string, label: string) => {
    const v = num(value);
    if (v !== null && !(v > 0)) errors.push(`${label} must be greater than 0.`);
    return v;
  };
  const kgPack = positive(f.kgPerPrimaryPack, "Net weight per primary pack");
  const grossPack = positive(f.grossWeightPerPackKg, "Gross weight per pack");
  const grossCarton = f.grossCartonOverridden
    ? positive(f.grossCartonWeightKg, "Gross carton weight")
    : null;
  if (f.storageModes.length < 1) errors.push("Choose at least one storage mode.");
  if (errors.length) return { ok: false, errors };

  const payload: Record<string, unknown> = {
    usage_scope: f.usageScope,
    order_moq_value: moq.v,
    order_moq_uom: moq.u,
    dispatch_min_qty: disp.v,
    dispatch_min_uom: disp.u,
    kg_per_primary_pack: kgPack,
    gross_weight_per_pack_kg: grossPack,
    storage_modes: f.storageModes,
    dietary_type: f.dietaryType,
    carton_fitment_id: f.cartonFitmentId,
    hamper_billing_mode: f.hamperBillingMode,
    gross_carton_weight_overridden: f.grossCartonOverridden,
  };
  // Only send the carton weight when overridden; otherwise Core computes it.
  if (f.grossCartonOverridden) payload.gross_carton_weight_kg = grossCarton;
  return { ok: true, payload };
}

/**
 * Direct master write. Contributors who can only submit drafts are blocked: Core has not yet
 * extended `catalogue_approve_product_draft_atomic_v1` for these columns (Core PR #726 notes).
 */
export async function saveBuilderColumns(
  productId: string,
  payload: Record<string, unknown>,
): Promise<ContractResult<null>> {
  const { error } = await (
    supabase as unknown as {
      from: (t: string) => {
        update: (v: Record<string, unknown>) => {
          eq: (
            k: string,
            v: string,
          ) => PromiseLike<{ error: { message: string; code?: string } | null }>;
        };
      };
    }
  )
    .from("products")
    .update(payload)
    .eq("id", productId);
  if (error) return { ok: false, ...classifyContractError(error) };
  return { ok: true, data: null };
}
