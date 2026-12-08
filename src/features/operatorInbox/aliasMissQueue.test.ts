import { describe, expect, it } from "vitest";
import { buildAliasMissQueue, buildAliasProposalPayload } from "./aliasMissQueue";
import type { InboundWhatsAppMessage } from "./types";

const alt = (sku: string, confidence: number) => ({
  product_id: `id-${sku}`,
  sku,
  product_name: `Product ${sku}`,
  confidence,
  matched_term: "x",
  match_source: "alias" as const,
});

const msg = (
  id: string,
  received_at: string,
  over: Record<string, unknown>,
): InboundWhatsAppMessage => ({
  id,
  customer_label: "Customer",
  body: "b",
  received_at,
  stored_resolution: {
    query: "pista roll",
    normalized_text: "pista roll",
    resolved_product_id: null,
    resolved_sku: null,
    resolved_name: null,
    confidence: 0.4,
    confidence_band: "LOW",
    action: "ask_clarification",
    reason: "no confident match",
    clarification_required: true,
    alternatives: [alt("A", 0.5), alt("B", 0.7), alt("C", 0.6), alt("D", 0.2)],
    pack_count: null,
    order_quantity: 1,
    ...over,
  } as InboundWhatsAppMessage["stored_resolution"],
});

describe("buildAliasMissQueue", () => {
  it("keeps misses, ranks the top three candidates and dedups by text (latest wins)", () => {
    const queue = buildAliasMissQueue([
      msg("old", "2026-12-01T00:00:00Z", {}),
      msg("new", "2026-12-02T00:00:00Z", {}),
    ]);
    expect(queue).toHaveLength(1);
    expect(queue[0].message_id).toBe("new");
    expect(queue[0].candidates.map((c) => c.sku)).toEqual(["B", "C", "A"]);
  });

  it("drops confident auto-suggested matches and messages without a stored resolution", () => {
    const resolved = msg("ok", "2026-12-02T00:00:00Z", {
      resolved_product_id: "p1",
      confidence: 0.95,
      confidence_band: "HIGH",
      action: "auto_suggest",
      clarification_required: false,
    });
    const none: InboundWhatsAppMessage = {
      ...msg("n", "2026-12-02T00:00:00Z", {}),
      stored_resolution: null,
    };
    expect(buildAliasMissQueue([resolved, none])).toEqual([]);
  });
});

describe("buildAliasProposalPayload", () => {
  it("is a pending proposal bound to the chosen candidate, never an active alias", () => {
    const [entry] = buildAliasMissQueue([msg("m", "2026-12-02T00:00:00Z", {})]);
    const payload = buildAliasProposalPayload(entry, entry.candidates[0]);
    expect(payload).toMatchObject({
      review_status: "pending",
      source: "operator_inbox_alias_miss",
      alias_text: "pista roll",
      product_id: "id-B",
      candidate_sku: "B",
    });
    expect(payload).not.toHaveProperty("is_active");
  });
});
