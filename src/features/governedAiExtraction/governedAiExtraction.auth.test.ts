import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FastCreateSuggestions } from "@/features/fastCreate/fastCreateSuggestions";
import { enrichFastCreateWithGovernedAi } from "./index";

const invokeMock = vi.fn();
const getSessionMock = vi.fn();
const fetchMock = vi.fn();

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      getSession: (...args: unknown[]) => getSessionMock(...args),
    },
    functions: {
      invoke: (...args: unknown[]) => invokeMock(...args),
    },
  },
}));

function buildBaseSuggestions(): FastCreateSuggestions {
  return {
    formPatch: { ingredients: "", allergen_warnings: "" },
    aliases: [{ alias: "heuristic alias", alias_type: "search_term" }],
    whatsappKeywords: ["heuristic"],
    searchKeywords: ["heuristic alias"],
    labelStarter: {
      product_name: "Pyramid Baklawa",
      ingredients_hint: "base ingredients",
      allergen_hint: "base allergens",
      net_weight_hint: "500g",
    },
    productTruthStarters: {
      piecesPerKg: null,
      traysPerMasterCarton: null,
      primaryPackSummary: null,
    },
    sources: {
      defaults: true,
      heuristicAliases: true,
      aiCompliance: false,
      aiAliases: false,
    },
  };
}

beforeEach(() => {
  invokeMock.mockReset();
  invokeMock.mockResolvedValue({ data: null, error: { message: "offline" } });
  getSessionMock.mockReset();
  fetchMock.mockReset();
  globalThis.fetch = fetchMock as typeof fetch;
  import.meta.env.VITE_SUPABASE_URL = "https://test-project.supabase.co";
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY = "must-never-be-used-as-bearer";
});

describe("Fast Create alias provider is disabled", () => {
  it.each(["true", "false", undefined])(
    "never calls the chat provider with AI flag %s",
    async (flag) => {
      vi.stubEnv("VITE_CATALOGUE_AI_ENABLED", flag);
      try {
        getSessionMock.mockResolvedValue({
          data: { session: { access_token: "staff-token" } },
          error: null,
        });
        const base = buildBaseSuggestions();
        const result = await enrichFastCreateWithGovernedAi(base, "Baklawa", "baklawa");
        expect(fetchMock).not.toHaveBeenCalled();
        expect(invokeMock).not.toHaveBeenCalled();
        expect(getSessionMock).not.toHaveBeenCalled();
        expect(result.suggestions.aliases).toEqual(base.aliases);
        expect(result.suggestions.sources.aiAliases).toBe(false);
        expect(result.provenance).toContainEqual(
          expect.objectContaining({ service: "oasis-ai-chat", fail_closed: true }),
        );
      } finally {
        vi.unstubAllEnvs();
      }
    },
  );
});
