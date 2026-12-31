import type { SupabaseClient } from "@supabase/supabase-js";
import { submitCatalogueDraft } from "@/features/catalogueDrafts/draftService";
import { supabase } from "@/integrations/supabase/client";
import { buildCategory1DraftPayload } from "./buildDraftPayload";
import type { Category1AuthorityRow } from "./types";

/**
 * A change to an existing product says only what the file says. Approval keeps every value left out, so the
 * name, SKU, publish flags and aliases are not sent, and no placeholder or category default is filled in.
 */
export function buildUpdatePayload(args: {
  row: Category1AuthorityRow;
  batchId: string;
  fileName: string;
  existingName?: string;
}) {
  const { row } = args;
  const full = buildCategory1DraftPayload(args);
  const { aliases: _aliases, sku_draft: _sku, flags: _flags, ...kept } = full;
  return {
    ...kept,
    identity: { ...full.identity, product_name: args.existingName ?? row.product_name },
    pricing: { ...full.pricing, hsn: row.hsn_code, gst_rate: row.gst_rate },
    compliance: { ...full.compliance, allergen_information: row.allergen_warnings },
  };
}

type Rule = { id: string } & Record<string, unknown>;

// The rule tables are read and compared here only; the approver writes them.
async function liveRule(table: string, productId: string, channelColumn: string) {
  const { data, error } = await (supabase as unknown as SupabaseClient)
    .from(table)
    .select("*")
    .eq("product_id", productId)
    .eq(channelColumn, "b2b")
    .order("updated_at", { ascending: false });
  if (error) throw new Error(error.message);
  const rules = (data ?? []) as Rule[];
  return rules.find((rule) => !rule.customer_type) ?? null;
}

const sameNumber = (a: unknown, b: number | null) => a != null && b != null && Number(a) === b;

async function proposeRule(
  draftType: "pricing" | "moq",
  current: Rule | null,
  payload: Record<string, unknown>,
) {
  const sent = await submitCatalogueDraft({
    draftType,
    operation: current ? "update" : "create",
    payload,
    targetRecordId: current?.id ?? null,
  });
  if (!sent.ok) throw new Error(sent.message);
}

/** Proposes the B2B price and minimum order that differ from the live ones. Returns what could not be sent. */
export async function submitRuleDrafts(
  row: Category1AuthorityRow,
  productId: string,
): Promise<string | null> {
  const failed: string[] = [];
  const uom = row.b2b_uom ?? row.primary_uom;
  if ((row.b2b_price ?? 0) > 0 && row.gst_rate != null && uom) {
    try {
      const current = await liveRule("product_pricing_rules", productId, "price_channel");
      const unchanged =
        current &&
        sameNumber(current.calculated_price, row.b2b_price) &&
        sameNumber(current.gst_rate, row.gst_rate) &&
        current.uom === uom;
      if (!unchanged) {
        await proposeRule("pricing", current, {
          scope: "product_pricing_rule",
          product_id: productId,
          price_channel: "b2b",
          price_type: "fixed_price",
          base_price: row.b2b_price,
          calculated_price: row.b2b_price,
          currency: "INR",
          uom,
          gst_rate: row.gst_rate,
          tax_inclusive: false,
          notes: "From menu import",
        });
      }
    } catch (error) {
      failed.push(`the price was not: ${error instanceof Error ? error.message : "no answer"}`);
    }
  }
  if ((row.moq_value ?? 0) > 0 && row.moq_uom) {
    try {
      const current = await liveRule("product_moq_rules", productId, "channel");
      const unchanged =
        current?.moq_applicable === true &&
        sameNumber(current.moq_value, row.moq_value) &&
        current.moq_uom === row.moq_uom &&
        (row.increment_value == null || sameNumber(current.increment_value, row.increment_value));
      if (!unchanged) {
        await proposeRule("moq", current, {
          scope: "product_moq_rule",
          product_id: productId,
          channel: "b2b",
          moq_value: row.moq_value,
          moq_uom: row.moq_uom,
          ...(row.increment_value == null ? {} : { increment_value: row.increment_value }),
          moq_applicable: true,
          notes: "From menu import",
        });
      }
    } catch (error) {
      failed.push(
        `the minimum order was not: ${error instanceof Error ? error.message : "no answer"}`,
      );
    }
  }
  return failed.length ? failed.join("; ") : null;
}
