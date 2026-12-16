import { describe, expect, it } from "vitest";
import { evaluateAiAvailability } from "./aiAvailability";
import { isAiGenerationBlockedByIdentity } from "./catalogueAiGenerationMerge";
import { computeCatalogueProductReadiness } from "./catalogueProductReadiness";

describe("AI Step 1 eligibility", () => {
  it("allows name-only products without requiring unrelated readiness fields", () => {
    const readiness = computeCatalogueProductReadiness({ product_name: "Coconut Durum" });
    const result = evaluateAiAvailability({
      permission: true,
      identityComplete: !isAiGenerationBlockedByIdentity(readiness),
    });
    expect(result.enabled).toBe(true);
    expect(result.checklist.find((item) => item.id === "step1")).toEqual({
      id: "step1",
      label: "Step 1 — product name is filled in",
      done: true,
    });
  });

  it("blocks blank names and explains the actual requirement", () => {
    const readiness = computeCatalogueProductReadiness({ product_name: " " });
    const result = evaluateAiAvailability({
      permission: true,
      identityComplete: !isAiGenerationBlockedByIdentity(readiness),
    });
    expect(result.enabled).toBe(false);
    expect(result.reason).toContain("add a product name");
    expect(result.checklist.find((item) => item.id === "step1")?.done).toBe(false);
  });
});
