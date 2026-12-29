import { submitCatalogueDraft } from "@/features/catalogueDrafts/draftService";
import { submitCataloguePricingDraft } from "@/features/productAuthority/syncChannelPricingFromForm";
import type { ProductQualityQueueRow } from "@/features/productQuality/productQualityQueue";
import { queueWriteFailure } from "@/features/productQuality/qualityFixes";
import { supabase } from "@/integrations/supabase/client";

/**
 * Changes to values a product already has. Every write is refused when the value no longer matches
 * what the person was looking at when they started typing.
 */

export type StoredValue = string | number | null;

export const WEIGHT_FIELDS = [
  { key: "piece", label: "One piece (g)", columns: ["grams_per_piece", "weight_per_pc_grams"] },
  { key: "net", label: "Pack, net (g)", columns: ["net_weight_g", "net_weight_grams"] },
  { key: "gross", label: "Pack, gross (g)", columns: ["gross_weight_g", "gross_weight_grams"] },
  { key: "carton", label: "Carton, gross (kg)", columns: ["gross_carton_weight_kg"] },
] as const;

export type WeightKey = (typeof WEIGHT_FIELDS)[number]["key"];

export const MOQ_CHANNELS = ["b2b", "retail", "distributor", "export", "horeca"];
export const MOQ_UNITS = ["kg", "pcs", "box", "pack", "jar", "tray", "carton", "master_carton"];

export const storedValue = (record: Record<string, unknown>, column: string): StoredValue => {
  const value = new Map(Object.entries(record)).get(column);
  return typeof value === "string" || typeof value === "number" ? value : null;
};

const positive = (value: StoredValue): boolean => value !== null && Number(value) > 0;

/** The weight shown for a field: its main column, else the older one. */
export function shownWeight(row: ProductQualityQueueRow, key: WeightKey): string {
  const field = WEIGHT_FIELDS.find((f) => f.key === key);
  const value = field?.columns.map((c) => storedValue(row.stored, c)).find(positive);
  return value === undefined || value === null ? "" : String(value);
}

export function weightEditError(key: WeightKey, value: string): string | null {
  const amount = Number(value);
  const most = key === "carton" ? 1_000 : 100_000;
  return Number.isFinite(amount) && amount > 0 && amount <= most
    ? null
    : `${key === "carton" ? "Carton weight" : "Weight"} must be above zero.`;
}

async function guardedProductUpdate(
  productId: string,
  patch: Map<string, unknown>,
  expected: Map<string, StoredValue>,
): Promise<string | null> {
  let query = supabase
    .from("products")
    .update(Object.fromEntries(patch) as never)
    .eq("id", productId);
  for (const [column, value] of expected) {
    query =
      value === null ? query.is(column as never, null) : query.eq(column as never, value as never);
  }
  return queueWriteFailure(await query.select("id"));
}

/** `loaded` is the product as it was when the person started typing. */
export async function changeWeight(
  productId: string,
  loaded: Record<string, unknown>,
  key: WeightKey,
  value: string,
): Promise<string | null> {
  const invalid = weightEditError(key, value);
  if (invalid) return invalid;
  const amount = Number(value);
  const field = WEIGHT_FIELDS.find((f) => f.key === key);
  if (!field) return "Unknown weight field.";
  const [main] = field.columns;
  const legacy = field.columns.at(1);
  const patch = new Map<string, unknown>([[main, amount]]);
  const expected = new Map<string, StoredValue>([[main, storedValue(loaded, main)]]);
  if (legacy) {
    const old = storedValue(loaded, legacy);
    expected.set(legacy, old);
    // Keep the older column in step, or screens that read it show the old weight.
    if (old !== null) patch.set(legacy, key === "gross" ? Math.round(amount) : amount);
  }
  if (key === "piece") {
    expected.set("pcs_per_kg", storedValue(loaded, "pcs_per_kg"));
    patch.set("pcs_per_kg", Number((1000 / amount).toFixed(2)));
  }
  // Without the override flag Core recalculates the carton weight and drops the typed one.
  if (key === "carton") patch.set("gross_carton_weight_overridden", true);
  return guardedProductUpdate(productId, patch, expected);
}

export async function changeHsn(
  productId: string,
  loaded: Record<string, unknown>,
  value: string,
): Promise<string | null> {
  return guardedProductUpdate(
    productId,
    new Map([["hsn_code", value]]),
    new Map([["hsn_code", storedValue(loaded, "hsn_code")]]),
  );
}

export type DescriptionColumn = "description" | "short_description";

export async function changeDescription(
  productId: string,
  loaded: Record<string, unknown>,
  column: DescriptionColumn,
  value: string,
): Promise<string | null> {
  const next = value.trim();
  if (!next) return "Description cannot be empty.";
  return guardedProductUpdate(
    productId,
    new Map([[column, next]]),
    new Map([[column, storedValue(loaded, column)]]),
  );
}

export type Rule = Record<string, unknown>;

export function ruleFor(rules: Rule[], column: string, channel: string): Rule | null {
  return (
    rules.find(
      (r) =>
        String(storedValue(r, column) ?? "").toLowerCase() === channel &&
        // A rule for one customer type is left to the Full Editor.
        !storedValue(r, "customer_type"),
    ) ?? null
  );
}

/** Refuses to propose a change to a rule that moved since it was shown. */
async function ruleMoved(
  table: "product_pricing_rules" | "product_moq_rules",
  column: string,
  productId: string,
  channel: string,
  loaded: Rule | null,
): Promise<string | null> {
  const { data, error } = await supabase.from(table).select("*").eq("product_id", productId);
  if (error) return error.message;
  const live = ruleFor((data ?? []) as Rule[], column, channel);
  const same =
    (live === null && loaded === null) ||
    (live !== null &&
      loaded !== null &&
      live.id === loaded.id &&
      live.updated_at === loaded.updated_at);
  return same
    ? null
    : "Not sent. This rule changed after you opened it. Refresh and check the new value.";
}

export type PriceChange = {
  channel: string;
  amount: string;
  uom: string;
  gstRate: string;
  taxInclusive: boolean;
};

export function priceChangeError(input: PriceChange): string | null {
  const amount = Number(input.amount);
  if (!(Number.isFinite(amount) && amount > 0 && amount < 1e9)) return "Price must be above zero.";
  if (!input.uom) return "Choose what the price is per.";
  const gst = input.gstRate.trim() ? Number(input.gstRate) : null;
  if (gst !== null && !(Number.isFinite(gst) && gst >= 0 && gst <= 100)) {
    return "GST must be between 0 and 100.";
  }
  if (gst === null && input.channel === "b2b") return "A B2B price needs a GST %.";
  return null;
}

/** Proposes a new or changed price. The live price changes only on approval in Central. */
export async function proposePrice(
  productId: string,
  loaded: Rule | null,
  input: PriceChange,
): Promise<string | null> {
  const invalid = priceChangeError(input);
  if (invalid) return invalid;
  const moved = await ruleMoved(
    "product_pricing_rules",
    "price_channel",
    productId,
    input.channel,
    loaded,
  );
  if (moved) return moved;
  const amount = Number(input.amount);
  const { data, error } = await submitCataloguePricingDraft({
    p_operation: loaded ? "update" : "create",
    p_target_record_id: loaded ? String(loaded.id) : null,
    p_payload: {
      scope: "product_pricing_rule",
      product_id: productId,
      price_channel: input.channel,
      price_type: "fixed_price",
      base_price: amount,
      calculated_price: amount,
      currency: "INR",
      uom: input.uom,
      gst_rate: input.gstRate.trim() ? Number(input.gstRate) : null,
      tax_inclusive: input.taxInclusive,
      source: "catalogue_local",
      approval_status: "draft",
    },
  });
  if (error) return error.message;
  const result = Array.isArray(data) ? data[0] : data;
  if (!result?.draft_id) return "The price was not recorded. Try again.";
  return result.already_pending
    ? "Not sent. A price for this channel is already waiting in Central."
    : null;
}

export type MoqChange = {
  channel: string;
  quantity: string;
  uom: string;
  step: string;
  cartonQty: string;
};

export function moqChangeError(input: MoqChange): string | null {
  const above = (v: string) => Number.isFinite(Number(v)) && Number(v) > 0 && Number(v) < 1e9;
  if (!above(input.quantity)) return "MOQ must be above zero.";
  if (!input.uom) return "Choose the MOQ unit.";
  if (input.step.trim() && !above(input.step)) return "The step must be above zero.";
  if (input.cartonQty.trim() && !above(input.cartonQty))
    return "Carton quantity must be above zero.";
  return null;
}

/** Proposes a new or changed MOQ and carton quantity for approval in Central. */
export async function proposeMoq(
  productId: string,
  loaded: Rule | null,
  input: MoqChange,
): Promise<string | null> {
  const invalid = moqChangeError(input);
  if (invalid) return invalid;
  const moved = await ruleMoved("product_moq_rules", "channel", productId, input.channel, loaded);
  if (moved) return moved;
  // Core keeps no one-per-channel rule for MOQ drafts, so look before adding another.
  const waiting = await supabase
    .from("catalogue_moq_drafts" as never)
    .select("payload")
    .eq("status", "pending_approval");
  if (waiting.error) return waiting.error.message;
  const already = (waiting.data as unknown as Array<{ payload: Rule | null }>).some(
    (d) => d.payload?.product_id === productId && d.payload.channel === input.channel,
  );
  if (already) return "Not sent. A MOQ for this channel is already waiting in Central.";

  const quantity = Number(input.quantity);
  // Keys left out keep their current value on approval.
  const step = input.step.trim()
    ? {
        increment_quantity: Number(input.step),
        increment_value: Number(input.step),
        increment_uom: input.uom,
      }
    : {};
  const carton = input.cartonQty.trim() ? { min_carton_qty: Number(input.cartonQty) } : {};
  const result = await submitCatalogueDraft({
    draftType: "moq",
    operation: loaded ? "update" : "create",
    targetRecordId: loaded ? String(loaded.id) : null,
    payload: {
      scope: "product_moq_rule",
      product_id: productId,
      channel: input.channel,
      customer_type: null,
      moq_applicable: true,
      is_active: true,
      min_order_quantity: quantity,
      moq_value: quantity,
      moq_uom: input.uom,
      ...step,
      ...carton,
    },
  });
  return result.ok ? null : result.message;
}
