import { describe, expect, it } from "vitest";
import {
  CURRENT_PRODUCT_AUTHORITY_NOT_LOADED_MESSAGE,
  catalogueReadyBlockedMessage,
  evaluateCatalogueReadyGate,
  evaluatePackagingReadiness,
  gateCatalogueReadyByAuthority,
  type PackagingTaxonomyAuthority,
  packagingAuthorityFromRulesResult,
} from "./catalogueReadyGate";
import { resolvePricing } from "./pricingAuthority";

const PACKAGING_AUTHORITY: PackagingTaxonomyAuthority = {
  activeCodes: new Set(["PAPERBOX", "TIN"]),
};

const READY_INPUT = {
  sku: "OAS-AS-BKL-ASS-PAPERBOX-0002",
  saleType: "retail_ready_pack" as const,
  pricing: resolvePricing({ mrp: 450, price_b2b: 380 }),
  packagingCode: "PAPERBOX",
  packagingAuthority: PACKAGING_AUTHORITY,
  heroImageUrl: "https://example.com/hero.jpg",
  truthScore: 7,
  truthMaxScore: 8,
};

describe("gateCatalogueReadyByAuthority (latest product/session save protection)", () => {
  const ready = evaluateCatalogueReadyGate(READY_INPUT);

  it("rejects a catalogue-ready save even when stale previous-product pricing evaluated ready", () => {
    expect(ready.allowed).toBe(true);
    const pending = gateCatalogueReadyByAuthority(ready, false);
    expect(pending.allowed).toBe(false);
    expect(pending.blockers).toContain(CURRENT_PRODUCT_AUTHORITY_NOT_LOADED_MESSAGE);
  });

  it("keeps the gate closed after failed media or channel fetch (no empty fallback)", () => {
    const failedAuthority = gateCatalogueReadyByAuthority(ready, false);
    expect(failedAuthority.allowed).toBe(false);
    expect(failedAuthority.blockers).toHaveLength(1);
    // Ordinary non-ready drafts are still permitted by ProductEdit's conditional guard.
  });

  it("allows catalogue-ready only once both current-session authorities hydrate", () => {
    expect(gateCatalogueReadyByAuthority(ready, true)).toEqual(ready);
  });

  it("retains independent invalid-SKU/pricing blockers after hydration completes", () => {
    const invalid = evaluateCatalogueReadyGate({ ...READY_INPUT, pricing: resolvePricing({}) });
    expect(gateCatalogueReadyByAuthority(invalid, true).allowed).toBe(false);
    expect(gateCatalogueReadyByAuthority(invalid, false).blockers).toContain("MRP missing");
  });
});

describe("evaluateCatalogueReadyGate", () => {
  it("allows a fully-ready retail pack", () => {
    const result = evaluateCatalogueReadyGate(READY_INPUT);
    expect(result.allowed).toBe(true);
    expect(result.blockers).toEqual([]);
  });

  it("blocks invalid SKU with an explicit reason", () => {
    const result = evaluateCatalogueReadyGate({ ...READY_INPUT, sku: "DRAFT-123" });
    expect(result.allowed).toBe(false);
    expect(result.blockers.join(" ")).toContain("SKU invalid");
  });

  it("blocks missing MRP for a sale product", () => {
    const result = evaluateCatalogueReadyGate({ ...READY_INPUT, pricing: resolvePricing({}) });
    expect(result.allowed).toBe(false);
    expect(result.blockers).toContain("MRP missing");
  });

  it("blocks missing packaging and missing hero image", () => {
    const result = evaluateCatalogueReadyGate({
      ...READY_INPUT,
      packagingCode: null,
      heroImageUrl: null,
    });
    expect(result.blockers).toContain("Packaging missing");
    expect(result.blockers).toContain("Hero image missing");
  });

  it("blocks (with a distinct reason) when packaging taxonomy authority hasn't loaded", () => {
    const result = evaluateCatalogueReadyGate({ ...READY_INPUT, packagingAuthority: null });
    expect(result.allowed).toBe(false);
    expect(result.blockers.join(" ")).toContain("taxonomy not loaded");
    expect(result.blockers).not.toContain("Packaging missing");
  });

  it("blocks Product Truth below the 70% threshold", () => {
    const result = evaluateCatalogueReadyGate({ ...READY_INPUT, truthScore: 5, truthMaxScore: 8 });
    expect(result.allowed).toBe(false);
    expect(result.blockers.join(" ")).toContain("below 70% threshold");
  });

  it("passes through Central preview blockers", () => {
    const result = evaluateCatalogueReadyGate({
      ...READY_INPUT,
      centralBlockers: ["SKU not mapped"],
    });
    expect(result.blockers).toContain("Central preview: SKU not mapped");
  });

  it("internal products can never be catalogue-ready, regardless of packaging authority state", () => {
    const result = evaluateCatalogueReadyGate({
      ...READY_INPUT,
      saleType: "internal_bom",
      packagingAuthority: null,
    });
    expect(result.allowed).toBe(false);
    expect(result.blockers).toEqual(["Internal / not-for-sale products cannot be catalogue-ready"]);
  });

  it("packaging_material never requires packaging readiness either", () => {
    const result = evaluateCatalogueReadyGate({
      ...READY_INPUT,
      saleType: "packaging_material",
      packagingAuthority: null,
    });
    expect(result.allowed).toBe(false);
    expect(result.blockers).toEqual(["Internal / not-for-sale products cannot be catalogue-ready"]);
  });

  // ProductEdit.tsx re-evaluates this gate from `form` on every render (useMemo) and an
  // effect auto-clears `is_catalogue_ready` + warns the moment a previously-ready product's
  // evaluation flips to `allowed: false` — these cases prove the gate itself produces that
  // flip for each blocker the audit named (Defect 3 regression coverage).
  describe("a previously-ready product that develops a blocker (Defect 3 regression)", () => {
    it("flips to blocked when MRP is removed", () => {
      const before = evaluateCatalogueReadyGate(READY_INPUT);
      expect(before.allowed).toBe(true);
      const after = evaluateCatalogueReadyGate({ ...READY_INPUT, pricing: resolvePricing({}) });
      expect(after.allowed).toBe(false);
      expect(after.blockers).toContain("MRP missing");
    });

    it("flips to blocked when the SKU becomes invalid", () => {
      const before = evaluateCatalogueReadyGate(READY_INPUT);
      expect(before.allowed).toBe(true);
      const after = evaluateCatalogueReadyGate({ ...READY_INPUT, sku: "DRAFT-999" });
      expect(after.allowed).toBe(false);
      expect(after.blockers.join(" ")).toContain("SKU invalid");
    });

    it("flips to blocked when the hero image is removed", () => {
      const before = evaluateCatalogueReadyGate(READY_INPUT);
      expect(before.allowed).toBe(true);
      const after = evaluateCatalogueReadyGate({ ...READY_INPUT, heroImageUrl: null });
      expect(after.allowed).toBe(false);
      expect(after.blockers).toContain("Hero image missing");
    });

    it("flips to blocked when packaging is cleared", () => {
      const before = evaluateCatalogueReadyGate(READY_INPUT);
      expect(before.allowed).toBe(true);
      const after = evaluateCatalogueReadyGate({ ...READY_INPUT, packagingCode: null });
      expect(after.allowed).toBe(false);
      expect(after.blockers).toContain("Packaging missing");
    });

    it("flips to blocked when Product Truth drops below the threshold", () => {
      const before = evaluateCatalogueReadyGate(READY_INPUT);
      expect(before.allowed).toBe(true);
      const after = evaluateCatalogueReadyGate({ ...READY_INPUT, truthScore: 4, truthMaxScore: 8 });
      expect(after.allowed).toBe(false);
      expect(after.blockers.join(" ")).toContain("below 70% threshold");
    });
  });

  describe("evaluatePackagingReadiness (Defect 1 regression)", () => {
    it("passes for a valid active taxonomy code with an agreeing SKU segment", () => {
      expect(
        evaluatePackagingReadiness({
          packagingCode: "PAPERBOX",
          sku: "OAS-AS-BKL-ASS-PAPERBOX-0002",
          packagingAuthority: PACKAGING_AUTHORITY,
        }),
      ).toBe(true);
    });

    it("blocks a whitespace-only code", () => {
      expect(
        evaluatePackagingReadiness({
          packagingCode: "   ",
          sku: null,
          packagingAuthority: PACKAGING_AUTHORITY,
        }),
      ).toBe(false);
    });

    it("blocks an arbitrary code that isn't in the active taxonomy", () => {
      expect(
        evaluatePackagingReadiness({
          packagingCode: "RANDOM_STRING",
          sku: null,
          packagingAuthority: PACKAGING_AUTHORITY,
        }),
      ).toBe(false);
    });

    it("blocks an inactive/retired code (not present in the active set)", () => {
      const authorityWithoutRetired: PackagingTaxonomyAuthority = { activeCodes: new Set(["TIN"]) };
      expect(
        evaluatePackagingReadiness({
          packagingCode: "PAPERBOX", // was active once, retired — no longer in the set
          sku: null,
          packagingAuthority: authorityWithoutRetired,
        }),
      ).toBe(false);
    });

    it("blocks a valid active code that disagrees with the SKU's own packaging segment", () => {
      expect(
        evaluatePackagingReadiness({
          packagingCode: "TIN",
          sku: "OAS-AS-BKL-ASS-PAPERBOX-0002", // SKU still encodes PAPERBOX — stale relative to TIN
          packagingAuthority: PACKAGING_AUTHORITY,
        }),
      ).toBe(false);
    });

    it("passes on a normalized case-insensitive match", () => {
      expect(
        evaluatePackagingReadiness({
          packagingCode: "paperbox",
          sku: "oas-as-bkl-ass-paperbox-0002",
          packagingAuthority: PACKAGING_AUTHORITY,
        }),
      ).toBe(true);
    });

    it("never silently passes when the taxonomy authority hasn't loaded", () => {
      expect(
        evaluatePackagingReadiness({
          packagingCode: "PAPERBOX",
          sku: "OAS-AS-BKL-ASS-PAPERBOX-0002",
          packagingAuthority: null,
        }),
      ).toBe(false);
    });

    it("blocks when only qty-per-pack-shaped input is passed as the code (not a real taxonomy code)", () => {
      expect(
        evaluatePackagingReadiness({
          packagingCode: "6",
          sku: null,
          packagingAuthority: PACKAGING_AUTHORITY,
        }),
      ).toBe(false);
    });

    it("blocks when a free-text pack description is passed as the code", () => {
      expect(
        evaluatePackagingReadiness({
          packagingCode: "6 pcs box",
          sku: null,
          packagingAuthority: PACKAGING_AUTHORITY,
        }),
      ).toBe(false);
    });

    it("passes when the SKU has no structured packaging segment to cross-check (e.g. draft SKU)", () => {
      expect(
        evaluatePackagingReadiness({
          packagingCode: "PAPERBOX",
          sku: "DRAFT-1234",
          packagingAuthority: PACKAGING_AUTHORITY,
        }),
      ).toBe(true);
    });
  });

  it("formats the exact blocked message", () => {
    const result = evaluateCatalogueReadyGate({
      ...READY_INPUT,
      pricing: resolvePricing({}),
      heroImageUrl: null,
    });
    const msg = catalogueReadyBlockedMessage(result);
    expect(msg).toMatch(/^Cannot mark catalogue-ready\. Missing: /);
    expect(msg).toContain("MRP missing");
    expect(msg).toContain("Hero image missing");
  });
});

describe("packagingAuthorityFromRulesResult (Bugbot regression on PR #77)", () => {
  it("builds an active-codes snapshot from a successful load", () => {
    const authority = packagingAuthorityFromRulesResult({
      rules: [
        { code_type: "packaging", code: "paperbox" },
        { code_type: "division", code: "AS" },
        { code_type: "packaging", code: "TIN" },
      ],
      error: null,
    });
    expect(authority).not.toBeNull();
    expect(authority?.activeCodes.has("PAPERBOX")).toBe(true);
    expect(authority?.activeCodes.has("TIN")).toBe(true);
    expect(authority?.activeCodes.has("AS")).toBe(false);
  });

  it("returns null when zero rules come back, whether or not an error is attached", () => {
    expect(packagingAuthorityFromRulesResult({ rules: [], error: null })).toBeNull();
    expect(
      packagingAuthorityFromRulesResult({
        rules: [],
        error: "sku_code_rules returned zero active rows",
      }),
    ).toBeNull();
    expect(packagingAuthorityFromRulesResult({ rules: [], error: "network error" })).toBeNull();
  });

  it("accepts a valid, non-empty fallback result even when an advisory error is still attached (Bugbot regression)", () => {
    // fetchActiveSkuCodeRules() can recover via its unfiltered fallback and still surface
    // the primary query's error message purely for diagnostics — that must not discard
    // otherwise-usable rules.
    const authority = packagingAuthorityFromRulesResult({
      rules: [{ code_type: "packaging", code: "TIN" }],
      error: "primary query failed, used fallback",
    });
    expect(authority).not.toBeNull();
    expect(authority?.activeCodes.has("TIN")).toBe(true);
  });
});

describe("evaluateCatalogueReadyGate ignorePendingPackagingAuthority (Bugbot regression on PR #77)", () => {
  it("by default, an unloaded packaging authority is a hard blocker on its own", () => {
    const result = evaluateCatalogueReadyGate({ ...READY_INPUT, packagingAuthority: null });
    expect(result.allowed).toBe(false);
    expect(result.blockers.join(" ")).toContain("taxonomy not loaded");
  });

  it("with ignorePendingPackagingAuthority, an unloaded packaging authority alone does not block", () => {
    const result = evaluateCatalogueReadyGate({
      ...READY_INPUT,
      packagingAuthority: null,
      ignorePendingPackagingAuthority: true,
    });
    expect(result.allowed).toBe(true);
    expect(result.blockers).toEqual([]);
  });

  it("with ignorePendingPackagingAuthority, other independently-confirmed blockers still apply", () => {
    const result = evaluateCatalogueReadyGate({
      ...READY_INPUT,
      packagingAuthority: null,
      ignorePendingPackagingAuthority: true,
      pricing: resolvePricing({}), // MRP missing — unrelated to packaging
      sku: "DRAFT-999", // invalid SKU — unrelated to packaging
    });
    expect(result.allowed).toBe(false);
    expect(result.blockers).toContain("MRP missing");
    expect(result.blockers.join(" ")).toContain("SKU invalid");
    expect(result.blockers.join(" ")).not.toContain("taxonomy not loaded");
  });

  it("with ignorePendingPackagingAuthority, a genuinely invalid packaging code is still caught once authority loads", () => {
    const result = evaluateCatalogueReadyGate({
      ...READY_INPUT,
      packagingAuthority: PACKAGING_AUTHORITY,
      ignorePendingPackagingAuthority: true,
      packagingCode: "NOT_A_REAL_CODE",
    });
    expect(result.allowed).toBe(false);
    expect(result.blockers).toContain("Packaging missing");
  });

  it("blocks B2B products with placeholder MOQ missing UOM (Point 36 fail-closed)", () => {
    const result = evaluateCatalogueReadyGate({
      ...READY_INPUT,
      saleType: "b2b_horeca",
      pricing: resolvePricing({ price_b2b: 2800 }),
      moq: { moq_rule_type: "fixed_min", moq_value: 1, moq_uom: null },
      channelMoqRules: [{ channel: "b2b", moqApplicable: true, moqValue: 1, moqUom: "kg" }],
      pricedChannels: ["b2b"],
    });
    expect(result.allowed).toBe(false);
    expect(result.blockers).toContain("MOQ UOM required when MOQ value is set");
  });

  it("accepts the B2B channel minimum when the product row has no MOQ rule of its own", () => {
    const input = {
      ...READY_INPUT,
      saleType: "b2b_horeca" as const,
      pricing: resolvePricing({ price_b2b: 2800 }),
      moq: { moq_value: 1, moq_uom: null },
      pricedChannels: ["b2b"],
    };
    const rule = { channel: "b2b", moqApplicable: true, moqValue: 3, moqUom: "kg" };
    expect(evaluateCatalogueReadyGate({ ...input, channelMoqRules: [rule] }).blockers).toEqual([]);
    expect(
      evaluateCatalogueReadyGate({ ...input, channelMoqRules: [{ ...rule, moqUom: null }] })
        .allowed,
    ).toBe(false);
  });

  it("blocks when channel pricing exists without channel MOQ rule", () => {
    const result = evaluateCatalogueReadyGate({
      ...READY_INPUT,
      moq: { moq_rule_type: "not_applicable" },
      pricedChannels: ["b2b"],
      channelMoqRules: [],
    });
    expect(result.allowed).toBe(false);
    expect(result.blockers).toContain("Channel MOQ missing for b2b");
  });
});
