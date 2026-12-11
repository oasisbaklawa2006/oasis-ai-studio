import type { FastCreateSuggestions } from "@/features/fastCreate/fastCreateSuggestions";
import type { AliasSeed } from "@/features/productLanguage/aliasSeedRules";
import { supabase } from "@/integrations/supabase/client";
import { parseChatCompletionStreamText } from "@/shared/ai/chatCompletionStream";
import { extractGovernedAliases } from "./governedAliasExtraction";
import { retiredComplianceProviderExtraction } from "./governedComplianceAiExtraction";
import type { GovernedAiProvenance } from "./types";

export const FAST_CREATE_ALIAS_FETCH_TIMEOUT_MS = 15_000;

export type GovernedFastCreateEnrichment = {
  suggestions: FastCreateSuggestions;
  provenance: GovernedAiProvenance[];
};

function cloneFastCreateSuggestions(base: FastCreateSuggestions): FastCreateSuggestions {
  return {
    ...base,
    formPatch: { ...base.formPatch },
    aliases: [...base.aliases],
    whatsappKeywords: [...base.whatsappKeywords],
    searchKeywords: [...base.searchKeywords],
    labelStarter: { ...base.labelStarter },
    productTruthStarters: { ...base.productTruthStarters },
    sources: { ...base.sources },
    complianceFieldMeta: { ...(base.complianceFieldMeta ?? {}) },
    extractionProvenance: [...(base.extractionProvenance ?? [])],
    pendingAiAliases: base.pendingAiAliases ? [...base.pendingAiAliases] : undefined,
  };
}

export type PersistableFastCreateAliasPayload = {
  aliases: AliasSeed[];
  whatsappKeywords: string[];
  searchKeywords: string[];
};

/**
 * Returns only aliases/keywords that are approved for canonical persistence.
 * AI-derived aliases remain in `pendingAiAliases` until explicitly approved.
 */
export function getPersistableFastCreateAliases(
  suggestions: FastCreateSuggestions,
): PersistableFastCreateAliasPayload {
  const pendingKeys = new Set(
    (suggestions.pendingAiAliases ?? []).map((alias) => alias.alias.trim().toLowerCase()),
  );
  const aliases = suggestions.aliases.filter(
    (alias) => !pendingKeys.has(alias.alias.trim().toLowerCase()),
  );
  const filterKeyword = (keyword: string) => !pendingKeys.has(keyword.trim().toLowerCase());

  return {
    aliases,
    whatsappKeywords: suggestions.whatsappKeywords.filter(filterKeyword),
    searchKeywords: suggestions.searchKeywords.filter(filterKeyword),
  };
}

function degradedAliasProvenance(reason: string): GovernedAiProvenance {
  return {
    service: "oasis-ai-chat",
    provider_status: "degraded",
    used_heuristic_fallback: false,
    fail_closed: true,
    uncertainty_reason: reason,
    invoked_at: new Date().toISOString(),
  };
}

/**
 * Governed AI enrichment for Fast Create. Only alias suggestions are AI-assisted and they stay
 * pending/reviewable; compliance fields are never AI-filled and canonical form values are never
 * silently overwritten.
 */
export async function enrichFastCreateWithGovernedAi(
  base: FastCreateSuggestions,
  productName: string,
  category: string,
): Promise<GovernedFastCreateEnrichment> {
  const next = cloneFastCreateSuggestions(base);
  const provenance: GovernedAiProvenance[] = [];

  // The compliance provider `generate-product-attributes` is retired (HTTP 410) and is no longer called.
  // GST, HSN, allergens, nutrition and shelf-life are entered manually or come from evidence; they are never
  // filled by AI or by a local guess. Record the fail-closed outcome so the review UI can explain it.
  provenance.push(retiredComplianceProviderExtraction().provenance);
  next.sources.aiCompliance = false;

  try {
    const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
    const accessToken = sessionData.session?.access_token?.trim() ?? "";
    const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;

    if (sessionError || !accessToken) {
      provenance.push(
        degradedAliasProvenance("Authenticated staff session required for alias enrichment"),
      );
    } else if (!supabaseUrl) {
      provenance.push(degradedAliasProvenance("Supabase URL unavailable"));
    } else {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), FAST_CREATE_ALIAS_FETCH_TIMEOUT_MS);
      try {
        const resp = await fetch(`${supabaseUrl}/functions/v1/oasis-ai-chat`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${accessToken}`,
          },
          signal: controller.signal,
          body: JSON.stringify({
            messages: [
              {
                role: "user",
                content: `Suggest 5 short B2B search aliases (comma-separated, no explanation) for Oasis product: "${productName}" in category "${category}".`,
              },
            ],
          }),
        });

        if (resp.ok) {
          const text = await resp.text();
          const assembled = parseChatCompletionStreamText(text);
          const rawFragments = assembled
            .split(/[,\n]/)
            .map((s) => s.trim().replace(/^[-*\d.]+\s*/, ""));
          const aliasExtraction = extractGovernedAliases(rawFragments);
          provenance.push(aliasExtraction.provenance);

          if (aliasExtraction.aliases.length > 0) {
            next.pendingAiAliases = aliasExtraction.aliases.map((alias) => ({
              alias,
              alias_type: "search_term",
            }));
            next.sources.aiAliases = aliasExtraction.provenance.provider_status === "ok";
          }
        } else {
          provenance.push(degradedAliasProvenance(`Alias provider HTTP ${resp.status}`));
        }
      } finally {
        clearTimeout(timeout);
      }
    }
  } catch (e) {
    provenance.push(
      degradedAliasProvenance(e instanceof Error ? e.message : "Alias enrichment failed"),
    );
  }

  next.extractionProvenance = [...(next.extractionProvenance ?? []), ...provenance];
  return { suggestions: next, provenance };
}
