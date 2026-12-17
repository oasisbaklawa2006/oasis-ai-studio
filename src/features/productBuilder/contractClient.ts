import { supabase } from "@/integrations/supabase/client";
import type { CartonFitment, FitmentDraft } from "./cartonFitment";
import type { BillingMode } from "./hamperGst";

/**
 * Typed wrappers over the Core Product Builder contract v1 (Core PR #726). The generated
 * Supabase types predate it, so calls go through one narrow, explicit seam here. Nothing in
 * this file creates schema; if Core has not applied the contract the calls fail closed.
 */
type Rpc = (
  fn: string,
  args?: Record<string, unknown>,
) => PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }>;
const rpc: Rpc = (fn, args) => (supabase as unknown as { rpc: Rpc }).rpc(fn, args);

export type TaxonomyKind =
  | "primary_pack_type"
  | "outer_carton_type"
  | "carton_fitment"
  | "pack_code"
  | "pack_uom"
  | "category"
  | "subcategory";

export type TaxonomyOption = { kind: TaxonomyKind; value: string; label: string };

export type ContractResult<T> =
  | { ok: true; data: T }
  | { ok: false; code: "unavailable" | "forbidden" | "invalid" | "error"; message: string };

const MISSING_RE = /could not find the function|does not exist|schema cache|42883|42P01|PGRST202/i;

export function classifyContractError(error: { message: string; code?: string }): {
  code: "unavailable" | "forbidden" | "invalid" | "error";
  message: string;
} {
  if (MISSING_RE.test(`${error.code ?? ""} ${error.message}`)) {
    return {
      code: "unavailable",
      message: "The Product Builder contract is not applied on this backend yet.",
    };
  }
  if (error.code === "42501" || /FORBIDDEN/i.test(error.message)) {
    return { code: "forbidden", message: "You do not have permission for this action." };
  }
  if (error.code === "22023" || error.code === "23514" || error.code === "23505") {
    return { code: "invalid", message: error.message };
  }
  return { code: "error", message: error.message };
}

async function call<T>(fn: string, args: Record<string, unknown>): Promise<ContractResult<T>> {
  const { data, error } = await rpc(fn, args);
  if (error) return { ok: false, ...classifyContractError(error) };
  return { ok: true, data: data as T };
}

export function listActiveTaxonomy(kind?: TaxonomyKind) {
  return call<TaxonomyOption[]>("product_taxonomy_active_options_v1", { p_kind: kind ?? null });
}

/** Non-admins land as `pending_approval`; the option is never usable until approved. */
export function addTaxonomyOption(kind: TaxonomyKind, value: string, label?: string) {
  return call<{ id: string; status: "active" | "pending_approval" | "rejected" }>(
    "add_product_taxonomy_option_v1",
    { p_kind: kind, p_value: value.trim(), p_label: label?.trim() || null },
  );
}

/** Editing a fitment never mutates the active one; it spawns a `pending_approval` version. */
export function proposeCartonFitment(d: FitmentDraft) {
  return call<CartonFitment>("propose_carton_fitment_v1", {
    p_fitment_code: d.fitment_code,
    p_label: d.label,
    p_length_cm: d.length_cm,
    p_width_cm: d.width_cm,
    p_height_cm: d.height_cm,
    p_empty_carton_weight_kg: d.empty_carton_weight_kg,
    p_cartons_per_pallet: d.cartons_per_pallet,
    p_pack_code: d.pack_code,
  });
}

export type HamperBillingRow = {
  billing_mode: BillingMode;
  gst_rate: number | null;
  hsn_code: string | null;
  component_count: number;
  warning: string | null;
};

export function hamperBillingSummary(hamperProductId: string) {
  return call<HamperBillingRow[]>("hamper_billing_summary_v1", {
    p_hamper_product_id: hamperProductId,
  });
}

/** Active fitments are read through the table (RLS applies); pending versions are never selectable. */
export async function listActiveFitments(): Promise<ContractResult<CartonFitment[]>> {
  const { data, error } = await (
    supabase as unknown as {
      from: (t: string) => {
        select: (c: string) => {
          eq: (
            k: string,
            v: string,
          ) => PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }>;
        };
      };
    }
  )
    .from("carton_fitments")
    .select("*")
    .eq("status", "active");
  if (error) return { ok: false, ...classifyContractError(error) };
  return { ok: true, data: (data ?? []) as CartonFitment[] };
}

/**
 * Cheap availability probe: the taxonomy RPC exists only once Core applies the contract.
 * "unavailable" keeps the new builder controls closed (fail-closed) instead of half-working.
 */
export async function probeProductBuilderContract(): Promise<
  "available" | "unavailable" | "error"
> {
  const r = await listActiveTaxonomy("pack_code");
  if (r.ok || r.code === "forbidden") return "available";
  return r.code === "unavailable" ? "unavailable" : "error";
}
