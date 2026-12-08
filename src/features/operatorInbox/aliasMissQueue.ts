import type {
  ProductUtteranceResolution,
  RuntimeAlternative,
} from "@/features/productIntelligence/runtime/types";
import type { InboundWhatsAppMessage } from "./types";

export type AliasMissEntry = {
  key: string;
  message_id: string;
  customer_label: string;
  received_at: string;
  utterance: string;
  normalized_text: string;
  reason: string;
  candidates: RuntimeAlternative[];
};

const MAX_CANDIDATES = 3;

/** A stored resolution that did not settle on a product with enough confidence. */
function isMiss(res: ProductUtteranceResolution): boolean {
  return (
    res.resolved_product_id === null ||
    res.action !== "auto_suggest" ||
    res.confidence_band === "LOW"
  );
}

/**
 * Unresolved or low-confidence WhatsApp utterances, deduplicated by normalised text
 * (latest wins), newest first. Reads stored resolver output only — no live resolution.
 * Genie (`ai-order-parse`) misses are not read here: that data is Core-owned and no
 * Studio read contract exists, so it is deliberately not mocked.
 */
export function buildAliasMissQueue(messages: readonly InboundWhatsAppMessage[]): AliasMissEntry[] {
  const byText = new Map<string, AliasMissEntry>();
  const newestFirst = [...messages].sort((a, b) => b.received_at.localeCompare(a.received_at));
  for (const message of newestFirst) {
    const res = message.stored_resolution;
    if (!res || !isMiss(res)) continue;
    const normalized = res.normalized_text.trim();
    if (!normalized || byText.has(normalized)) continue;
    const candidates = [...res.alternatives]
      .sort((a, b) => b.confidence - a.confidence)
      .slice(0, MAX_CANDIDATES);
    byText.set(normalized, {
      key: `${message.id}:${normalized}`,
      message_id: message.id,
      customer_label: message.customer_label,
      received_at: message.received_at,
      utterance: res.query,
      normalized_text: normalized,
      reason: res.reason,
      candidates,
    });
  }
  return [...byText.values()];
}

/**
 * Governed alias proposal: always a *draft* for review (same contract as the pilot alias
 * review's non-direct path). It never writes a live alias, so it needs no new Core contract.
 */
export function buildAliasProposalPayload(entry: AliasMissEntry, candidate: RuntimeAlternative) {
  return {
    scope: "product_alias",
    alias: entry.normalized_text,
    alias_text: entry.normalized_text,
    term_type: "alias",
    alias_type: "alias",
    channel_scope: ["whatsapp"],
    review_status: "pending",
    product_id: candidate.product_id,
    canonical_name: candidate.product_name,
    source: "operator_inbox_alias_miss",
    source_message_id: entry.message_id,
    candidate_sku: candidate.sku,
    candidate_confidence: candidate.confidence,
  };
}
