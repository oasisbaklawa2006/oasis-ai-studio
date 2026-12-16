/**
 * Governed AI content-generation gateway for the Catalogue Product AI Studio.
 *
 * Calls only the dedicated `catalogue-ai-copy` Edge Function. The legacy `oasis-ai-chat` endpoint
 * has a general B2B prompt and is not an approved catalogue-copy contract, so this gateway must
 * never fall back to it. The feature is disabled unless VITE_CATALOGUE_AI_ENABLED is exactly true.
 */

import { describeAiHttpError } from "@/features/catalogueAiStudio/aiAvailability";
import {
  buildAuthoritativeChannelSource,
  validateGovernedChannelCopy,
  validateProviderChannelEnvelope,
} from "@/features/governedChannelCopy";
import {
  validateGovernedHindiDescription,
  validateProviderMultilingualEnvelope,
} from "@/features/governedMultilingual";
import {
  GOVERNED_NAMING_PROMPT_VERSION,
  validateGovernedCatalogueCopy,
  validateProviderReviewEnvelope,
} from "@/features/governedProductNaming";
import { supabase } from "@/integrations/supabase/client";
import {
  CATALOGUE_AI_COPY_SERVICE,
  extractInferenceProvenanceFromPayload,
  type InferenceOperationProvenance,
  isGovernedCatalogueCopyResponse,
} from "@/shared/ai/inferenceProvenance";
import type { CatalogueDraftContent, CatalogueDraftContentKey } from "./catalogueDraftTypes";
import { CATALOGUE_DRAFT_CONTENT_KEYS } from "./catalogueDraftTypes";

export interface CatalogueAiSourceFacts {
  productName: string;
  category?: string | null;
  subcategory?: string | null;
  packSize?: string | null;
  saleTypeLabel?: string | null;
  storageInstructions?: string | null;
  shelfLifeDays?: number | null;
}

/** Fixed-order snapshot of every fact sent to the governed catalogue AI gateway. */
export function catalogueAiFactsSignature(facts: CatalogueAiSourceFacts): string {
  return JSON.stringify([
    facts.productName,
    facts.category ?? null,
    facts.subcategory ?? null,
    facts.packSize ?? null,
    facts.saleTypeLabel ?? null,
    facts.storageInstructions ?? null,
    facts.shelfLifeDays ?? null,
  ]);
}

export const CATALOGUE_AI_TONES = [
  "Premium",
  "Informational",
  "Concise",
  "Sales-focused",
  "Technical",
] as const;
export type CatalogueAiTone = (typeof CATALOGUE_AI_TONES)[number];
const DEFAULT_TONE: CatalogueAiTone = "Informational";

export function mapCatalogueAiTone(tone: CatalogueAiTone): "premium" | "warm" | "concise" {
  if (tone === "Premium" || tone === "Sales-focused") return "premium";
  if (tone === "Concise" || tone === "Technical") return "concise";
  return "warm";
}

export function buildCatalogueContentPrompt(
  facts: CatalogueAiSourceFacts,
  tone: CatalogueAiTone = DEFAULT_TONE,
): string {
  const factLines = [
    `product_name: ${facts.productName}`,
    `category: ${facts.category ?? "(not set)"}`,
    `subcategory: ${facts.subcategory ?? "(not set)"}`,
    `pack_size: ${facts.packSize ?? "(not set)"}`,
    `sale_type: ${facts.saleTypeLabel ?? "(not set)"}`,
    `storage_instructions: ${facts.storageInstructions ?? "(not set)"}`,
    `shelf_life_days: ${facts.shelfLifeDays ?? "(not set)"}`,
  ].join("\n");
  return [
    "You are writing wholesale/retail catalogue marketing copy for a bakery/confectionery brand called Oasis.",
    `Write in a ${tone} tone throughout.`,
    "Base every statement strictly on the facts given below. Do not invent or imply price, ingredients,",
    "allergens, nutrition values, tax/HSN/GST information, or any compliance/legal claim — those are set",
    "elsewhere by a human and are not part of this task.",
    "",
    "Facts:",
    factLines,
    "",
    "Respond with ONLY a single JSON object, no markdown fences, no explanation, with exactly these string keys:",
    CATALOGUE_DRAFT_CONTENT_KEYS.join(", "),
    "",
    "- catalogue_title: short retail catalogue title, under 80 characters.",
    "- short_description: one to two sentence retail summary.",
    "- long_description: a fuller retail description, three to five sentences.",
    "- b2b_sales_copy: wholesale/HoReCa-focused copy emphasizing bulk/business value.",
    "- export_catalogue_copy: export-buyer-focused copy.",
    "- whatsapp_product_message: a short WhatsApp-style draft message (this tool never sends it).",
    "- hindi_description: a genuine Hindi-language description (Devanagari script, not Hinglish or transliteration).",
    "- storage_shelf_life_copy: presentation of storage/shelf-life guidance using ONLY the storage_instructions",
    '  and shelf_life_days facts above; if either is "(not set)", write only',
    '  "Refer to product label for storage and shelf-life details." and nothing more specific.',
  ].join("\n");
}

export { parseChatCompletionStreamText } from "@/shared/ai/chatCompletionStream";

export function extractJsonObject(text: string): unknown | null {
  const withoutFences = text.replace(/```(?:json)?/gi, "").trim();
  const start = withoutFences.indexOf("{");
  const end = withoutFences.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) return null;
  try {
    return JSON.parse(withoutFences.slice(start, end + 1));
  } catch {
    return null;
  }
}

export type CatalogueAiValidationResult =
  | { ok: true; content: CatalogueDraftContent }
  | { ok: false; reason: string };

export function validateAiCatalogueContent(parsed: unknown): CatalogueAiValidationResult {
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
    return { ok: false, reason: "AI response was not a JSON object." };
  const row = parsed as Record<string, unknown>;
  const content = {} as CatalogueDraftContent;
  const missingOrInvalid: string[] = [];
  for (const key of CATALOGUE_DRAFT_CONTENT_KEYS) {
    const value = row[key];
    if (typeof value !== "string" || !value.trim()) {
      missingOrInvalid.push(key);
      continue;
    }
    content[key as CatalogueDraftContentKey] = value.trim();
  }
  if (missingOrInvalid.length > 0)
    return {
      ok: false,
      reason: `AI response was missing or had an invalid value for: ${missingOrInvalid.join(", ")}.`,
    };
  return { ok: true, content };
}

export type CatalogueAiGenerationResult =
  | { ok: true; content: CatalogueDraftContent; provenance: InferenceOperationProvenance }
  | { ok: false; reason: string };

export const CATALOGUE_AI_TIMEOUT_MS = 30_000;

export async function generateCatalogueContentDraft(
  facts: CatalogueAiSourceFacts,
  tone: CatalogueAiTone = DEFAULT_TONE,
): Promise<CatalogueAiGenerationResult> {
  const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
  const anonKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  const enabled = import.meta.env.VITE_CATALOGUE_AI_ENABLED === "true";
  if (!enabled)
    return { ok: false, reason: "Governed AI generation is not enabled in this environment." };
  if (!supabaseUrl || !anonKey)
    return { ok: false, reason: "AI generation is not configured in this environment." };

  let sessionData: { session: { access_token: string } | null };
  let sessionError: unknown;
  try {
    ({ data: sessionData, error: sessionError } = await supabase.auth.getSession());
  } catch {
    return { ok: false, reason: "Session unavailable. Sign in again to use AI generation." };
  }
  const accessToken = sessionData.session?.access_token;
  if (sessionError || !accessToken)
    return {
      ok: false,
      reason: "Sign in with an authorized internal account to use AI generation.",
    };

  let resp: Response;
  let payload: unknown;
  const controller = new AbortController();
  const timeout = setTimeout(() => {
    controller.abort();
  }, CATALOGUE_AI_TIMEOUT_MS);
  try {
    resp = await fetch(`${supabaseUrl}/functions/v1/catalogue-ai-copy`, {
      method: "POST",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
        apikey: anonKey,
      },
      body: JSON.stringify({
        productName: facts.productName,
        category: facts.category ?? undefined,
        subcategory: facts.subcategory ?? undefined,
        packSize: facts.packSize ?? undefined,
        saleTypeLabel: facts.saleTypeLabel ?? undefined,
        storageInstructions: facts.storageInstructions ?? undefined,
        shelfLifeDays: facts.shelfLifeDays ?? undefined,
        tone: mapCatalogueAiTone(tone),
      }),
    });
    payload = await resp.json().catch(() => null);
  } catch {
    return {
      ok: false,
      reason: controller.signal.aborted
        ? "AI generation timed out. Review your draft before trying again."
        : "Could not reach the AI generation service. Check connectivity and retry.",
    };
  } finally {
    clearTimeout(timeout);
  }
  if (controller.signal.aborted)
    return { ok: false, reason: "AI generation timed out. Review your draft before trying again." };
  if (!resp.ok)
    return {
      ok: false,
      reason: describeAiHttpError(resp.status),
    };

  const envelopeCheck = validateProviderReviewEnvelope(payload);
  if (envelopeCheck.ok === false) return { ok: false, reason: envelopeCheck.reason };
  if (!isGovernedCatalogueCopyResponse(payload))
    return { ok: false, reason: "AI response could not be parsed as structured content." };

  const multilingualEnvelopeCheck = validateProviderMultilingualEnvelope(payload);
  if (multilingualEnvelopeCheck.ok === false)
    return { ok: false, reason: multilingualEnvelopeCheck.reason };
  if ((payload as Record<string, unknown>).source_version !== GOVERNED_NAMING_PROMPT_VERSION) {
    return { ok: false, reason: "Multilingual response used an unexpected source_version." };
  }

  const schemaCheck = validateAiCatalogueContent((payload as { content: unknown }).content);
  if (schemaCheck.ok === false) return { ok: false, reason: schemaCheck.reason };
  const groundingCheck = validateGovernedCatalogueCopy(schemaCheck.content, {
    product_name: facts.productName,
    category: facts.category,
    subcategory: facts.subcategory,
    pack_size: facts.packSize,
  });
  if (groundingCheck.ok === false) return { ok: false, reason: groundingCheck.reason };

  const hindiCheck = validateGovernedHindiDescription(groundingCheck.content.hindi_description, {
    product_name: facts.productName,
    category: facts.category,
    subcategory: facts.subcategory,
    pack_size: facts.packSize,
    source_version: GOVERNED_NAMING_PROMPT_VERSION,
  });
  if (hindiCheck.ok === false) return { ok: false, reason: hindiCheck.reason };

  const channelSource = buildAuthoritativeChannelSource({
    product_name: facts.productName,
    category: facts.category,
    subcategory: facts.subcategory,
    pack_size: facts.packSize,
    source_version: GOVERNED_NAMING_PROMPT_VERSION,
    shelf_life_days: facts.shelfLifeDays,
    storage_instructions: facts.storageInstructions,
  });
  const channelCheck = validateGovernedChannelCopy(
    {
      b2b_sales_copy: groundingCheck.content.b2b_sales_copy,
      export_catalogue_copy: groundingCheck.content.export_catalogue_copy,
      whatsapp_product_message: groundingCheck.content.whatsapp_product_message,
      storage_shelf_life_copy: groundingCheck.content.storage_shelf_life_copy,
    },
    channelSource,
  );
  if (channelCheck.ok === false) return { ok: false, reason: channelCheck.reason };

  const channelEnvelopeCheck = validateProviderChannelEnvelope(payload);
  if (channelEnvelopeCheck.ok === false) return { ok: false, reason: channelEnvelopeCheck.reason };

  const provenance = extractInferenceProvenanceFromPayload(payload, {
    service: CATALOGUE_AI_COPY_SERVICE,
    human_review_required: true,
    suggestion_only: true,
    provider_status: "ok",
    fail_closed: false,
  });
  return {
    ok: true,
    content: { ...groundingCheck.content, hindi_description: hindiCheck.value },
    provenance,
  };
}
