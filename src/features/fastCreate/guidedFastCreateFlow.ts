import type { FastCreateDraftSnapshot } from "@/features/fastCreate/fastCreateDraft";
import { inferCategoryFromProductText } from "@/features/fastCreate/intake/productTextParser";
import type { FastCreateCategoryKey } from "@/features/productDefaults/categoryDefaults";

export const GUIDED_FAST_CREATE_STEPS = [
  { id: "capture", label: "Photo & name", order: 1 },
  { id: "suggestions", label: "Review suggestions", order: 2 },
  { id: "details", label: "Sale details", order: 3 },
  { id: "submit", label: "Approve & create draft", order: 4 },
] as const;

export type GuidedFastCreateStepId = (typeof GUIDED_FAST_CREATE_STEPS)[number]["id"];

export type GuidedCategorySuggestion = {
  suggestedKey: FastCreateCategoryKey;
  source: "name_heuristic" | "intake";
};

export function suggestCategoryFromDraft(
  draft: FastCreateDraftSnapshot,
): GuidedCategorySuggestion | null {
  if (draft.categoryKey) return null;
  const fromName = inferCategoryFromProductText(draft.productName);
  if (!fromName) return null;
  return { suggestedKey: fromName, source: "name_heuristic" };
}

export function canLeaveGuidedStep(
  step: GuidedFastCreateStepId,
  draft: FastCreateDraftSnapshot,
  opts: { readyToCreate: boolean; missingRequired: string[] },
): { ok: boolean; reason?: string } {
  switch (step) {
    case "capture":
      if (!draft.productName.trim()) {
        return { ok: false, reason: "Enter a product name to continue." };
      }
      return { ok: true };
    case "suggestions":
      if (!draft.categoryKey) {
        return { ok: false, reason: "Select or accept a product line before continuing." };
      }
      if (!draft.suggestions) {
        return { ok: false, reason: "Generate suggestions and review them before continuing." };
      }
      return { ok: true };
    case "details":
      if (!opts.readyToCreate && opts.missingRequired.length > 0) {
        return {
          ok: false,
          reason: `Complete required sale details: ${opts.missingRequired.join(", ")}.`,
        };
      }
      return { ok: true };
    case "submit":
      if (!opts.readyToCreate) {
        return {
          ok: false,
          reason: `Cannot create yet — missing: ${opts.missingRequired.join(", ")}.`,
        };
      }
      return { ok: true };
    default:
      return { ok: false, reason: "Unknown step." };
  }
}

export function nextGuidedStep(step: GuidedFastCreateStepId): GuidedFastCreateStepId | null {
  const idx = GUIDED_FAST_CREATE_STEPS.findIndex((s) => s.id === step);
  if (idx < 0 || idx >= GUIDED_FAST_CREATE_STEPS.length - 1) return null;
  return GUIDED_FAST_CREATE_STEPS[idx + 1].id;
}

export function previousGuidedStep(step: GuidedFastCreateStepId): GuidedFastCreateStepId | null {
  const idx = GUIDED_FAST_CREATE_STEPS.findIndex((s) => s.id === step);
  if (idx <= 0) return null;
  return GUIDED_FAST_CREATE_STEPS[idx - 1].id;
}
