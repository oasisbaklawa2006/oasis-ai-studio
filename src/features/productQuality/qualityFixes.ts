import { resolveChannelUom } from "@/features/productAuthority/channelPricingMapper";
import { submitCataloguePricingDraft } from "@/features/productAuthority/syncChannelPricingFromForm";
import { reciprocalConflict } from "@/features/productAuthority/unitConversion";
import type {
  BulkQualityField,
  ProductQualityQueueRow,
  StoredGst,
} from "@/features/productQuality/productQualityQueue";
import { supabase } from "@/integrations/supabase/client";
import { WRITE_NOT_PERSISTED_MESSAGE, writeFailure } from "@/lib/verifiedWrite";

/** Writes for the quality queue. Every value is typed or chosen by a person. */

export const QUEUE_NOT_SAVED_MESSAGE =
  "The change was not saved. The record may have changed, been removed, or become unavailable to you. Refresh and try again.";

/** Why a queue write failed, or null. A write that matched no row gets the queue's wording. */
export function queueWriteFailure(result: Parameters<typeof writeFailure>[0]): string | null {
  const failure = writeFailure(result);
  return failure === WRITE_NOT_PERSISTED_MESSAGE ? QUEUE_NOT_SAVED_MESSAGE : failure;
}

export type WeightBasis = "piece" | "pack";

export const PRICE_CHANNEL_OPTIONS = [
  { value: "b2b", label: "B2B", taxInclusive: false },
  { value: "mrp", label: "MRP", taxInclusive: true },
  { value: "retail", label: "Retail", taxInclusive: true },
  { value: "export", label: "Export", taxInclusive: false },
] as const;

export const PRICE_UNITS = ["kg", "box", "pack", "jar", "tray", "pcs", "packet", "tub", "carton"];

export type PriceInput = {
  channel: string;
  amount: string;
  uom: string;
  gstRate: string;
  taxInclusive: boolean;
};

export type PendingPrice = { channel: string; amount: number | null; uom: string | null };

export function defaultPriceUnit(row: ProductQualityQueueRow, channel: string): string {
  const unit = resolveChannelUom(channel, row.unitFields)?.toLowerCase() ?? "";
  return PRICE_UNITS.includes(unit) ? unit : "";
}

export function weightError(value: string): string | null {
  const grams = Number(value);
  return Number.isFinite(grams) && grams > 0 && grams <= 100_000
    ? null
    : "Weight must be grams above zero.";
}

/** The GST sent with a price: what was typed, else the product's own rate. */
export function priceGst(row: ProductQualityQueueRow, typed: string): number | null {
  if (typed.trim()) return Number(typed);
  return row.gstRate;
}

export function priceError(row: ProductQualityQueueRow, input: PriceInput): string | null {
  const amount = Number(input.amount);
  if (!(Number.isFinite(amount) && amount > 0 && amount < 1e9)) {
    return "Price must be above zero.";
  }
  if (!input.uom) return "Choose what the price is per (kg, box, jar…).";
  const gst = priceGst(row, input.gstRate);
  if (gst !== null && !(Number.isFinite(gst) && gst >= 0 && gst <= 100)) {
    return "GST must be between 0 and 100.";
  }
  if (gst === null && input.channel === "b2b") return "A B2B price needs a GST %.";
  return null;
}

/** Writes HSN or GST, only while the product still holds what was loaded. */
export async function writeTaxField(
  field: BulkQualityField,
  change: { productId: string; from: string | number | null; to: string; storedGst: StoredGst },
): Promise<string | null> {
  const rate = Number(change.to);
  const patch =
    field === "gst_rate" ? { gst_rate: rate, gst_percentage: rate } : { hsn_code: change.to };
  let guarded = supabase.from("products").update(patch).eq("id", change.productId);
  if (field === "gst_rate") {
    // Both columns are written, so both must be unchanged.
    for (const [column, stored] of [
      ["gst_rate", change.storedGst.rate],
      ["gst_percentage", change.storedGst.percentage],
    ] as const) {
      guarded = stored === null ? guarded.is(column, null) : guarded.eq(column, stored);
    }
  } else {
    guarded =
      change.from === null
        ? // An empty HSN may be stored as "" rather than null.
          guarded.or("hsn_code.is.null,hsn_code.eq.")
        : guarded.eq("hsn_code", String(change.from));
  }
  return queueWriteFailure(await guarded.select("id"));
}

/** Fills a missing weight. Never replaces a weight that is already there. */
export async function writeWeight(
  row: ProductQualityQueueRow,
  basis: WeightBasis,
  value: string,
): Promise<string | null> {
  const invalid = weightError(value);
  if (invalid) return invalid;
  const grams = Number(value);
  if (basis === "pack") {
    const result = await supabase
      .from("products")
      .update({ net_weight_g: grams })
      .eq("id", row.productId)
      .or("net_weight_g.is.null,net_weight_g.lte.0")
      .or("net_weight_grams.is.null,net_weight_grams.lte.0")
      .select("id");
    return queueWriteFailure(result);
  }
  const conflict = reciprocalConflict(row.pcsPerKg, grams);
  if (conflict) return conflict;
  // The Full Editor keeps pieces per kg beside the piece weight.
  const patch =
    row.pcsPerKg === null
      ? { grams_per_piece: grams, pcs_per_kg: Number((1000 / grams).toFixed(2)) }
      : { grams_per_piece: grams };
  const update = supabase
    .from("products")
    .update(patch as never)
    .eq("id", row.productId)
    .or("grams_per_piece.is.null,grams_per_piece.lte.0")
    .or("weight_per_pc_grams.is.null,weight_per_pc_grams.lte.0");
  // Pieces per kg was checked above against what was loaded, so it must not have moved since.
  const guarded =
    row.pcsPerKg === null
      ? update.is("pcs_per_kg" as never, null)
      : update.eq("pcs_per_kg" as never, row.pcsPerKg as never);
  return queueWriteFailure(await guarded.select("id"));
}

export async function renameProduct(
  row: ProductQualityQueueRow,
  name: string,
): Promise<string | null> {
  const next = name.trim();
  if (!next) return "Name cannot be empty.";
  const update = supabase
    .from("products")
    .update({ name: next, product_name: next } as never)
    .eq("id", row.productId);
  const byName = row.legacyName === null ? update : update.eq("name", row.legacyName);
  const guarded =
    row.storedProductName === null
      ? byName.is("product_name" as never, null)
      : byName.eq("product_name" as never, row.storedProductName as never);
  return queueWriteFailure(await guarded.select("id"));
}

export type PriceResult = { ok: true; alreadyPending: boolean } | { ok: false; reason: string };

/** Sends a price for approval in Oasis Central. It does not change the live price. */
export async function submitPrice(
  row: ProductQualityQueueRow,
  input: PriceInput,
): Promise<PriceResult> {
  const invalid = priceError(row, input);
  if (invalid) return { ok: false, reason: invalid };
  const existing = await supabase
    .from("product_pricing_rules")
    .select("id, price_channel")
    .eq("product_id", row.productId);
  if (existing.error) return { ok: false, reason: existing.error.message };
  const ruleId =
    (existing.data ?? []).find((r) => r.price_channel?.toLowerCase() === input.channel)?.id ?? null;
  const amount = Number(input.amount);
  const { data, error } = await submitCataloguePricingDraft({
    p_operation: ruleId ? "update" : "create",
    p_target_record_id: ruleId,
    p_payload: {
      scope: "product_pricing_rule",
      product_id: row.productId,
      price_channel: input.channel,
      price_type: "fixed_price",
      base_price: amount,
      calculated_price: amount,
      currency: "INR",
      uom: input.uom,
      gst_rate: priceGst(row, input.gstRate),
      tax_inclusive: input.taxInclusive,
      source: "catalogue_local",
      approval_status: "draft",
    },
  });
  if (error) return { ok: false, reason: error.message };
  const result = Array.isArray(data) ? data[0] : data;
  if (!result?.draft_id) return { ok: false, reason: "The price was not recorded. Try again." };
  return { ok: true, alreadyPending: result.already_pending === true };
}

/** Prices already waiting for approval, by product. Empty when they cannot be read. */
export async function loadPendingPrices(): Promise<Map<string, PendingPrice[]>> {
  const out = new Map<string, PendingPrice[]>();
  let rows: unknown = null;
  try {
    const { data, error } = await supabase
      .from("catalogue_pricing_drafts" as never)
      .select("payload")
      .eq("status", "pending_approval");
    if (!error) rows = data;
  } catch {
    // The queue still works; Core refuses a second draft for the same price.
  }
  for (const { payload } of (rows ?? []) as Array<{ payload: Record<string, unknown> | null }>) {
    const productId = payload?.product_id;
    if (typeof productId !== "string") continue;
    const amount = Number(payload?.calculated_price ?? payload?.base_price);
    out.set(productId, [
      ...(out.get(productId) ?? []),
      {
        channel: String(payload?.price_channel ?? "").toLowerCase(),
        amount: Number.isFinite(amount) && amount > 0 ? amount : null,
        uom: typeof payload?.uom === "string" ? payload.uom : null,
      },
    ]);
  }
  return out;
}

export function pendingPriceLabel(p: PendingPrice): string {
  const amount = p.amount === null ? "" : ` ₹${p.amount}${p.uom ? ` per ${p.uom}` : ""}`;
  return `${p.channel.toUpperCase() || "Price"}${amount} waiting for approval in Central`;
}
