import { describe, expect, it } from "vitest";
import * as complianceSuggestions from "./complianceSuggestions";
import {
  buildAiComplianceResponse,
  parseAiComplianceResponse,
  responseIncludesRequiredDisclaimer,
} from "./complianceSuggestions";

describe("complianceSuggestions", () => {
  it("marks GST/HSN AI output as suggestion only with disclaimer", () => {
    const response = buildAiComplianceResponse({ hsn_code: "18069090", gst_rate: "5" });
    expect(response.suggestion_only).toBe(true);
    expect(response.approved).toBe(false);
    expect(responseIncludesRequiredDisclaimer(response)).toBe(true);
    expect(response.disclaimer).toContain("GST/HSN");
  });

  it("exposes no local generator of GST/HSN/shelf-life/allergen values", () => {
    const exported = Object.keys(complianceSuggestions);
    expect(exported).not.toContain("buildHeuristicComplianceSuggestions");
    expect(exported).not.toContain("resolveAiComplianceResponse");
  });

  it("parseAiComplianceResponse accepts edge function shape", () => {
    const parsed = parseAiComplianceResponse({
      suggestion_only: true,
      approved: false,
      disclaimer: "AI suggestion only. Final GST/HSN must be approved manually by authorized user.",
      suggestions: { hsn_code: "18069090", gst_rate: "5" },
    });
    expect(parsed?.suggestions.hsn_code).toBe("18069090");
  });

  it("parseAiComplianceResponse accepts live Central flat payload", () => {
    const parsed = parseAiComplianceResponse({
      hsn_code: "19059090",
      gst_percentage: 18,
      ingredients: "Synthetic ingredients",
      allergen_warnings: "Synthetic allergens",
      nutrition_facts: "Per 100g synthetic",
    });
    expect(parsed?.approved).toBe(false);
    expect(parsed?.suggestion_only).toBe(true);
    expect(parsed?.suggestions.hsn_code).toBe("19059090");
    expect(parsed?.suggestions.gst_rate).toBe(18);
    expect(parsed?.suggestions.nutritional_info).toBe("Per 100g synthetic");
  });

  it("parseAiComplianceResponse returns null for an unusable payload instead of inventing values", () => {
    expect(parseAiComplianceResponse({ ok: false, message: "down" })).toBeNull();
    expect(parseAiComplianceResponse(null)).toBeNull();
    expect(parseAiComplianceResponse({})).toBeNull();
  });
  it("requires suggestion_only === true and approved === false before accepting governed values", () => {
    const base = { disclaimer: "AI suggestion only.", suggestions: { hsn_code: "1" } };
    const valid = { ...base, suggestion_only: true, approved: false };
    expect(parseAiComplianceResponse(valid)?.suggestions.hsn_code).toBe("1");
    const rejected = [
      { ...base, suggestion_only: true, approved: "true" },
      { ...base, suggestion_only: true, approved: "false" },
      { ...base, suggestion_only: true, approved: 0 },
      { ...base, suggestion_only: true, approved: null },
      { ...base, suggestion_only: true },
      { ...base, suggestion_only: true, approved: true },
      { ...base, approved: false },
      { ...base, suggestion_only: "true", approved: false },
      { ...base, suggestion_only: 1, approved: false },
      { ...base, suggestion_only: false, approved: false },
    ];
    for (const payload of rejected) {
      expect(parseAiComplianceResponse(payload)).toBeNull();
    }
  });
  it("never falls back to the flat parser when a governed wrapper is present but unusable", () => {
    const flat = { hsn_code: "18069090", gst_rate: "5", shelf_life_days: "180" };
    const mixed = [
      { suggestion_only: true, approved: "true", suggestions: {}, ...flat },
      { suggestion_only: true, approved: false, suggestions: {}, ...flat },
      { suggestion_only: true, approved: false, suggestions: null, ...flat },
      { suggestion_only: true, approved: false, suggestions: "x", ...flat },
      { suggestion_only: true, approved: false, suggestions: [], ...flat },
      { suggestions: {}, ...flat },
      { suggestion_only: true, approved: "true", suggestions: { ingredients: "x" }, ...flat },
      { suggestion_only: true, suggestions: { hsn_code: "1" }, ...flat },
    ];
    for (const payload of mixed) {
      expect(parseAiComplianceResponse(payload)).toBeNull();
    }
  });

  it("still accepts a genuinely flat legacy payload, with or without safe flags", () => {
    const flat = { hsn_code: "19059090", gst_percentage: 18 };
    expect(parseAiComplianceResponse(flat)?.suggestions.hsn_code).toBe("19059090");
    expect(parseAiComplianceResponse({ ...flat, approved: false })?.approved).toBe(false);
    expect(
      parseAiComplianceResponse({ ...flat, suggestion_only: true, approved: false }),
    ).not.toBeNull();
  });

  it("rejects a flat legacy payload whose governance flags are not exactly the safe values", () => {
    const flat = { hsn_code: "19059090", gst_percentage: 18 };
    for (const flags of [
      { approved: true },
      { approved: "true" },
      { approved: null },
      { approved: 0 },
      { suggestion_only: false },
      { suggestion_only: "true" },
      { suggestion_only: null },
    ]) {
      expect(parseAiComplianceResponse({ ...flat, ...flags })).toBeNull();
    }
  });
});
