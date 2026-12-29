import type { FastCreateSuggestions } from "@/features/fastCreate/fastCreateSuggestions";
import type { AliasSeed } from "@/features/productLanguage/aliasSeedRules";
import { retiredComplianceProviderExtraction } from "./governedComplianceAiExtraction";
import type { GovernedAiProvenance } from "./types";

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
 * Fast Create enrichment is local only until a budget-governed alias endpoint is available.
 * Compliance fields are never AI-filled and canonical form values are never silently overwritten.
 */
export async function enrichFastCreateWithGovernedAi(
  base: FastCreateSuggestions,
  _productName: string,
  _category: string,
): Promise<GovernedFastCreateEnrichment> {
  const next = cloneFastCreateSuggestions(base);
  const provenance: GovernedAiProvenance[] = [];

  // The compliance provider `generate-product-attributes` is retired (HTTP 410) and is no longer called.
  // GST, HSN, allergens, nutrition and shelf-life are entered manually or come from evidence; they are never
  // filled by AI or by a local guess. Record the fail-closed outcome so the review UI can explain it.
  // A provider that was never called is "degraded", not "failed": "failed" means a malformed answer
  // and blocks the save.
  provenance.push({
    ...retiredComplianceProviderExtraction().provenance,
    provider_status: "degraded",
  });
  next.sources.aiCompliance = false;

  // Never invoke the legacy chat provider, even when catalogue AI is enabled.
  // Keep existing heuristic/manual aliases and preserve any prior pending-review exclusions.
  next.sources.aiAliases = false;
  provenance.push(
    degradedAliasProvenance("Automatic alias suggestions are disabled. Enter aliases manually."),
  );

  next.extractionProvenance = [...(next.extractionProvenance ?? []), ...provenance];
  return { suggestions: next, provenance };
}
