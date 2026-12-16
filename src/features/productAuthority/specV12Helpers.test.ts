import { describe, expect, it } from "vitest";
import { describeAiHttpError, evaluateAiAvailability } from "../catalogueAiStudio/aiAvailability";
import {
  cartonCbm,
  composeCartonDimensionsText,
  parseCartonDimensionsText,
} from "./cartonDimensions";
import { findSimilarLabels, suggestCode } from "./classificationSimilarity";
import { derivePackDefaults, fillBlankOnly } from "./packDefaults";
import {
  addPendingClassification,
  isStrictEnumField,
  pendingLabelsFor,
} from "./pendingClassification";
import {
  applyFamilyChoice,
  familyOptions,
  PRODUCT_FAMILIES,
  resolveDisplayFamilyKey,
} from "./productFamilies";
import { computeReadinessLanes } from "./readinessStrip";
import { deriveDivisionCode, plainSkuError } from "./skuSegments";
import {
  buildConversionNote,
  composeConversionNote,
  reciprocalConflict,
  reciprocalPatch,
} from "./unitConversion";

describe("product families", () => {
  it("has the seven agreed families", () => {
    expect(PRODUCT_FAMILIES).toHaveLength(7);
  });
  it("maps families to existing product_class values", () => {
    expect(applyFamilyChoice("ready_to_sell_branded_packs")).toEqual({
      product_class: "ready_pack",
      product_family: "ready_to_sell_branded_packs",
    });
    expect(applyFamilyChoice("service_or_customization")).toEqual({
      product_class: "service_or_customization",
    });
  });
  it("preserves legacy values for display without rewriting", () => {
    expect(resolveDisplayFamilyKey({ product_family: "bulk_sweets" })).toBe(
      "countable_bulk_sweets",
    );
    expect(resolveDisplayFamilyKey({ product_family: null, product_class: "gift_hamper" })).toBe(
      "gift_boxes",
    );
    expect(resolveDisplayFamilyKey({ product_family: "General", product_class: null })).toBe("");
  });
  it("keeps the legacy service option only for legacy records", () => {
    expect(familyOptions("ready_pack")).toHaveLength(7);
    expect(familyOptions("service_or_customization")).toHaveLength(8);
  });
});

describe("reciprocal calculator", () => {
  it("derives only the other field", () => {
    expect(reciprocalPatch("pieces_per_kg", "55")).toEqual({ approximate_piece_weight_g: "18.18" });
    expect(reciprocalPatch("approximate_piece_weight_g", "18")).toEqual({ pieces_per_kg: "56" });
  });
  it("clears the derived field when the edited one is cleared", () => {
    expect(reciprocalPatch("pieces_per_kg", "")).toEqual({ approximate_piece_weight_g: "" });
  });
  it("flags contradictions but accepts rounding", () => {
    expect(reciprocalConflict("56", "18")).toBeNull();
    expect(reciprocalConflict("3", "300")).toBeNull();
    expect(reciprocalConflict("100", "18")).toMatch(/contradict/);
    expect(reciprocalConflict("50000", "0.01")).toMatch(/contradict/);
    expect(reciprocalConflict("8000", "0.13")).toBeNull();
  });
  it("builds the note from verified inputs only", () => {
    expect(buildConversionNote({ pieces_per_kg: 55 })).toBe("Approx. 55 pieces per kg");
    expect(
      buildConversionNote({ primary_pack_uom: "jar", qty_per_pack: 500, qty_content_uom: "g" }),
    ).toBe("1 jar = 500 g");
    expect(buildConversionNote({})).toBe("");
    expect(composeConversionNote("1 jar = 500 g", "Sold chilled")).toBe(
      "1 jar = 500 g — Sold chilled",
    );
  });
});

describe("carton dimensions", () => {
  it("round-trips and derives CBM", () => {
    const text = composeCartonDimensionsText({ l: "40", w: "30", h: "20" });
    expect(text).toBe("L 40 cm × W 30 cm × H 20 cm");
    expect(parseCartonDimensionsText(text)).toEqual({ l: "40", w: "30", h: "20" });
    expect(cartonCbm({ l: "40", w: "30", h: "20" })).toBe(0.024);
  });
  it("parses loose formats and rejects partials", () => {
    expect(parseCartonDimensionsText("40x30x20")).toEqual({ l: "40", w: "30", h: "20" });
    expect(composeCartonDimensionsText({ l: "40", w: "", h: "20" })).toBe("");
    expect(parseCartonDimensionsText(null)).toEqual({ l: "", w: "", h: "" });
  });
});

describe("classification guards", () => {
  it("detects exact and near duplicates", () => {
    const existing = ["Silver Tin", "Paper Box", "Crystal"];
    expect(findSimilarLabels("silver tins", existing)[0]?.label).toBe("Silver Tin");
    expect(findSimilarLabels("PAPER  BOX", existing)[0]?.kind).toBe("exact");
    expect(findSimilarLabels("Wooden Crate", existing)).toEqual([]);
  });
  it("suggests unique codes", () => {
    expect(suggestCode("Silver Tin", ["SILVERTIN"])).toBe("SILVERTI2");
  });
  it("stores pending labels without duplicates and flags strict enums", () => {
    const a = addPendingClassification(null, "storage_type", "Cold Chain", () => "t");
    const b = addPendingClassification(a, "storage_type", "cold chain", () => "t");
    expect(b.pending).toHaveLength(1);
    expect(pendingLabelsFor(b, "storage_type")).toEqual(["Cold Chain"]);
    expect(isStrictEnumField("storage_type")).toBe(true);
    expect(isStrictEnumField("category")).toBe(false);
  });
});

describe("pack defaults / sku / readiness / ai", () => {
  it("derives units from a pack and fills blanks only", () => {
    const d = derivePackDefaults({ primary_pack_type: "Jar", qty_per_pack: 500 });
    expect(d?.primary_uom).toBe("jar");
    expect(derivePackDefaults({ primary_pack_type: "NA" })).toBeNull();
    expect(
      fillBlankOnly({ moq_value: "5", b2b_uom: "" }, { moq_value: "1", b2b_uom: "jar" }),
    ).toEqual({
      b2b_uom: "jar",
    });
  });
  it("derives division from category and maps SKU errors", () => {
    expect(deriveDivisionCode("DRG", ["AS", "CH"])).toBe("CH");
    expect(deriveDivisionCode("ZZZ", ["AS"], "AS")).toBe("AS");
    expect(plainSkuError({ message: 'relation "sku_code_rules" does not exist' })).not.toMatch(
      /sku_code_rules/,
    );
  });
  it("separates readiness lanes", () => {
    const lanes = computeReadinessLanes({ product_name: "x" });
    expect(lanes.map((l) => l.key)).toEqual(["catalogue", "order_intake", "factory"]);
    expect(lanes[0].actions.some((a) => a.target === "product-class")).toBe(true);
  });
  it("gates AI and maps HTTP errors", () => {
    expect(evaluateAiAvailability({ permission: false, identityComplete: true }).enabled).toBe(
      false,
    );
    expect(evaluateAiAvailability({ permission: true, identityComplete: false }).reason).toMatch(
      /Step 1/,
    );
    expect(evaluateAiAvailability({ permission: true, identityComplete: true }).enabled).toBe(true);
    for (const s of [401, 403, 429, 502, 503])
      expect(describeAiHttpError(s)).not.toMatch(/status/i);
  });
});

describe("custom options store", () => {
  const mem = () => {
    const m = new Map<string, string>();
    return {
      getItem: (k: string) => m.get(k) ?? null,
      setItem: (k: string, v: string) => void m.set(k, v),
    };
  };
  it("persists, de-duplicates and merges custom options", async () => {
    const { addCustomOption, readCustomOptions, mergeOptions } = await import(
      "./customOptionsStore"
    );
    const st = mem();
    addCustomOption("product_type", { v: "Halwa", label: "Halwa" }, st);
    addCustomOption("product_type", { v: "halwa", label: "halwa" }, st);
    expect(readCustomOptions("product_type", st)).toHaveLength(1);
    expect(
      mergeOptions([{ v: "Baklawa", label: "Baklawa" }], readCustomOptions("product_type", st)).map(
        (o) => o.v,
      ),
    ).toEqual(["Baklawa", "Halwa"]);
    expect(readCustomOptions("other", st)).toEqual([]);
  });
});

describe("scoped subcategories", () => {
  it("lists only the selected category's subcategories plus its own custom ones", async () => {
    const { scopeSubcategories } = await import("./useTaxonomy");
    const rule = (code: string, description: string | null = null) => ({
      code,
      label: code,
      code_type: "subcategory",
      description,
    });
    const rules = [
      rule("PYR"),
      rule("ROL"),
      rule("EID"),
      rule("CUSTBKL", "category:BKL"),
      rule("CUSTDAT", "category:DAT"),
    ];
    expect(scopeSubcategories(rules, "BKL").map((o) => o.v)).toEqual(["PYR", "ROL", "CUSTBKL"]);
    expect(scopeSubcategories(rules, "HMP").map((o) => o.v)).toEqual(["EID"]);
    expect(scopeSubcategories(rules, "DAT").map((o) => o.v)).toEqual(["CUSTDAT"]);
    expect(scopeSubcategories(rules, "")).toEqual([]);
  });
});

describe("review follow-ups", () => {
  it("large pieces-per-kg values do not conflict with their own generated weight", async () => {
    const { reciprocalConflict: conflict, reciprocalPatch: patch } = await import(
      "./unitConversion"
    );
    const generated = patch("pieces_per_kg", "8000");
    expect(generated.approximate_piece_weight_g).toBe("0.13");
    expect(conflict("8000", generated.approximate_piece_weight_g)).toBeNull();
    expect(patch("pieces_per_kg", "55").approximate_piece_weight_g).toBe("18.18");
  });

  it("keeps session options when persistent storage is unavailable", async () => {
    const { addCustomOption, readCustomOptions } = await import("./customOptionsStore");
    addCustomOption("sess-field", { v: "A", label: "A" }, null);
    addCustomOption("sess-field", { v: "B", label: "B" }, null);
    expect(readCustomOptions("sess-field", null).map((o) => o.v)).toEqual(["A", "B"]);
  });

  it("distinguishes a failed AI permission check from a pending one", () => {
    expect(evaluateAiAvailability({ permission: "error", identityComplete: true }).reason).toMatch(
      /could not verify/i,
    );
    expect(evaluateAiAvailability({ permission: null, identityComplete: true }).reason).toMatch(
      /checking/i,
    );
  });
});
