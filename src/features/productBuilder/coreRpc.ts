import { supabase } from "@/integrations/supabase/client";
import type { TaxonomyKind } from "./contract";

type RpcResult<T> = Promise<{ data: T | null; error: { message: string } | null }>;
type RpcCall = (name: string, args?: Record<string, unknown>) => RpcResult<unknown>;

// Core owns these RPCs (oasis-supabase-core #726); they are not in the generated Database types.
const rpc = supabase.rpc.bind(supabase) as unknown as RpcCall;

export type TaxonomyOption = {
  id?: string;
  kind: TaxonomyKind;
  value: string;
  label: string;
  status?: "active" | "pending_approval" | "rejected";
};

export type CartonFitment = {
  id: string;
  fitment_code: string;
  version: number;
  label: string;
  length_cm: number;
  width_cm: number;
  height_cm: number;
  empty_carton_weight_kg: number;
  cartons_per_pallet: number | null;
  pack_code: string;
  status: "active" | "pending_approval" | "superseded" | "rejected";
};

async function call<T>(name: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await rpc(name, args);
  if (error) throw new Error(error.message);
  return data as T;
}

/** Active (approved) options only — pending additions never reach global dropdowns. */
export async function fetchActiveTaxonomyOptions(kind?: TaxonomyKind): Promise<TaxonomyOption[]> {
  const rows = await call<TaxonomyOption[] | null>("product_taxonomy_active_options_v1", {
    p_kind: kind ?? null,
  });
  return rows ?? [];
}

/** "+ Add New": admins create active options; everyone else creates pending_approval. */
export function addTaxonomyOption(kind: TaxonomyKind, value: string, label?: string) {
  return call<TaxonomyOption>("add_product_taxonomy_option_v1", {
    p_kind: kind,
    p_value: value,
    p_label: label ?? null,
  });
}

export function decideTaxonomyOption(id: string, approve: boolean) {
  return call<TaxonomyOption>("decide_product_taxonomy_option_v1", {
    p_id: id,
    p_approve: approve,
  });
}

/** A fitment edit creates a new pending_approval version; active SKUs are never mutated. */
export function proposeCartonFitment(input: {
  fitment_code: string;
  label: string;
  length_cm: number;
  width_cm: number;
  height_cm: number;
  empty_carton_weight_kg: number;
  cartons_per_pallet: number | null;
  pack_code: string;
}) {
  return call<CartonFitment>("propose_carton_fitment_v1", {
    p_fitment_code: input.fitment_code,
    p_label: input.label,
    p_length_cm: input.length_cm,
    p_width_cm: input.width_cm,
    p_height_cm: input.height_cm,
    p_empty_carton_weight_kg: input.empty_carton_weight_kg,
    p_cartons_per_pallet: input.cartons_per_pallet,
    p_pack_code: input.pack_code,
  });
}

export function decideCartonFitment(id: string, approve: boolean) {
  return call<CartonFitment>("decide_carton_fitment_v1", { p_fitment_id: id, p_approve: approve });
}

/** Read active fitments (staff-readable under Core RLS). */
export async function fetchActiveCartonFitments(): Promise<CartonFitment[]> {
  const { data, error } = await (
    supabase.from as unknown as (t: string) => {
      select: (c: string) => { eq: (c: string, v: string) => RpcResult<CartonFitment[]> };
    }
  )("carton_fitments")
    .select("*")
    .eq("status", "active");
  if (error) throw new Error(error.message);
  return data ?? [];
}

/** SKU inherits fitment dimensions; the form displays them read-only. */
export function inheritedCartonDimensions(
  f: Pick<CartonFitment, "length_cm" | "width_cm" | "height_cm"> | null,
) {
  return f ? { length_cm: f.length_cm, width_cm: f.width_cm, height_cm: f.height_cm } : null;
}

/** Mirror of Core `compute_gross_carton_weight_kg_v1` for live preview only (Core is authoritative). */
export function previewGrossCartonWeightKg(
  cartonQty: number | null,
  grossWeightPerPackKg: number | null,
  emptyCartonWeightKg: number | null,
): number | null {
  if (!cartonQty || cartonQty <= 0 || grossWeightPerPackKg === null) return null;
  return Math.round((cartonQty * grossWeightPerPackKg + (emptyCartonWeightKg ?? 0)) * 1e6) / 1e6;
}
