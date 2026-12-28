import { describe, expect, it } from "vitest";
import { emptyFastCreateDraft } from "@/features/fastCreate/fastCreateDraft";
import {
  canLeaveGuidedStep,
  nextGuidedStep,
  suggestCategoryFromDraft,
} from "@/features/fastCreate/guidedFastCreateFlow";

describe("guidedFastCreateFlow", () => {
  it("suggests baklawa line from product name keywords", () => {
    const draft = emptyFastCreateDraft();
    draft.productName = "Cashew Pyramid Gift Box";
    expect(suggestCategoryFromDraft(draft)?.suggestedKey).toBe("baklawa");
  });

  it("blocks leaving capture without a name", () => {
    const draft = emptyFastCreateDraft();
    expect(
      canLeaveGuidedStep("capture", draft, { readyToCreate: false, missingRequired: [] }).ok,
    ).toBe(false);
  });

  it("advances step order", () => {
    expect(nextGuidedStep("capture")).toBe("suggestions");
    expect(nextGuidedStep("submit")).toBeNull();
  });
});
