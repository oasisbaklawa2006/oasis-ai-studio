/**
 * Rules for a direct Full Editor save: never write over someone else's newer value, never send a
 * price the person did not change, and never block an existing product on a code it already has.
 */
import { supabase } from "@/integrations/supabase/client";
import {
  CHANNEL_PRICING_FORM_FIELD_KEYS,
  FORM_FIELD_TO_PRICE_CHANNEL,
  resolveChannelUom,
} from "./channelPricingMapper";
import { assertStructuredSkuForSave, isDraftSku } from "./skuGuard";

type Row = Record<string, unknown>;

/** Written by their own editors while the product is open. */
const OWNED_ELSEWHERE = new Set(["hero_image_url", "image_url", "variant_key"]);

const stable = (value: unknown): string =>
  JSON.stringify(value, (_key, v: unknown) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b)))
      : v,
  );

const isBlank = (value: unknown): boolean => value === null || value === undefined || value === "";

export function sameStoredValue(a: unknown, b: unknown): boolean {
  if (isBlank(a) || isBlank(b)) return isBlank(a) && isBlank(b);
  if (typeof a === "number" || typeof b === "number") return Number(a) === Number(b);
  return stable(a) === stable(b);
}

const column = (row: Row, key: string): unknown => new Map(Object.entries(row)).get(key);

/** Columns this editor manages whose stored value changed since the product was opened. */
export function movedColumns(row: Row, loaded: Row, live: Row): string[] {
  return Object.keys(row).filter(
    (key) => !OWNED_ELSEWHERE.has(key) && !sameStoredValue(column(loaded, key), column(live, key)),
  );
}

/** Only what differs from the product as opened, so untouched columns are never rewritten. */
export function changedColumns(row: Row, loaded: Row): Row {
  return Object.fromEntries(
    Object.entries(row).filter(([key, value]) => !sameStoredValue(value, column(loaded, key))),
  );
}

export function staleSaveMessage(columns: string[]): string {
  const names = columns.map((c) => c.replaceAll("_", " ")).join(", ");
  return `Not saved. Someone changed ${names} after you opened this product. Copy your edits, then reload the page.`;
}

const PRICE_UNIT_KEYS = [
  "primary_uom",
  "b2b_uom",
  "retail_uom",
  "b2b_price_basis",
  "retail_price_basis",
  "currency",
];

function priceTouched(
  form: Row,
  loaded: Row | null,
  field: keyof typeof FORM_FIELD_TO_PRICE_CHANNEL,
) {
  if (!loaded) return true;
  const channel = column(FORM_FIELD_TO_PRICE_CHANNEL, field) as string;
  const amount = (row: Row) => (isBlank(column(row, field)) ? null : Number(column(row, field)));
  return (
    amount(form) !== amount(loaded) ||
    resolveChannelUom(channel, form) !== resolveChannelUom(channel, loaded)
  );
}

/** The form reduced to the prices the person actually changed, ready for the price proposal. */
export function changedPriceForm(form: Row, loaded: Row | null): Row {
  const units = PRICE_UNIT_KEYS.filter((key) => !isBlank(column(form, key)));
  const prices = CHANNEL_PRICING_FORM_FIELD_KEYS.filter(
    (field) => Number(column(form, field)) > 0 && priceTouched(form, loaded, field),
  );
  return Object.fromEntries([...units, ...prices].map((key) => [key, column(form, key)]));
}

const EDITABLE_PRICE_FIELDS = ["mrp", "b2b_price", "export_price"];

/** A price typed as zero or less is a mistake to fix, not a proposal to send or drop silently. */
export function priceEntryError(form: Row, loaded: Row | null): string | null {
  const bad = EDITABLE_PRICE_FIELDS.some((field) => {
    const value = column(form, field);
    if (isBlank(value) || Number(value) > 0) return false;
    return !sameStoredValue(value, loaded ? column(loaded, field) : undefined);
  });
  return bad ? "A price must be above zero. Clear the field if there is no price." : null;
}

/** An existing product keeps the code it has; new and changed codes must be structured. */
export function skuSaveBlockReason(sku: unknown, storedSku: unknown): string | null {
  const next = String(sku ?? "").trim();
  if (next && next === String(storedSku ?? "").trim() && !isDraftSku(next)) return null;
  const guard = assertStructuredSkuForSave(next);
  return guard.ok === false ? guard.reason : null;
}

export type SafeUpdateResult = { data: Row; error: null } | { data: null; error: unknown };

/** Long text would not fit in the request address, so it is checked by the read above only. */
const filterable = (value: unknown): value is string | number | boolean =>
  typeof value === "number" ||
  typeof value === "boolean" ||
  (typeof value === "string" && value.length <= 200);

export async function updateProductSafely(
  productId: string,
  row: Row,
  loaded: Row,
): Promise<SafeUpdateResult> {
  const read = await supabase.from("products").select("*").eq("id", productId).single();
  if (read.error) return { data: null, error: read.error };
  const live = read.data as Row;
  const moved = movedColumns(row, loaded, live);
  if (moved.length) return { data: null, error: staleSaveMessage(moved) };

  const patch = changedColumns(row, loaded);
  if (!Object.keys(patch).length) return { data: live, error: null };

  let query = supabase
    .from("products")
    .update(patch as never)
    .eq("id", productId);
  for (const key of Object.keys(patch)) {
    const old = column(live, key);
    if (old === null) query = query.is(key as never, null);
    else if (filterable(old)) query = query.eq(key as never, old as never);
  }
  const written = await query.select();
  if (written.error) return { data: null, error: written.error };
  const saved = written.data?.[0] as Row | undefined;
  return saved
    ? { data: saved, error: null }
    : {
        data: null,
        error:
          "Not saved. The product changed while saving, or you may not edit it. Reload and check.",
      };
}

/** A saved product is re-read without its channel prices; put back the ones that did not send. */
export function formWithUnsentPrices<T extends Row>(reloaded: T, unsent: Row): T {
  return { ...reloaded, ...unsent };
}
