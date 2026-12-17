import { describe, expect, it } from "vitest";
import {
  archetypeDefaults,
  archetypeFromFamily,
  cartonCountForPack,
  resolveCascade,
  STORE_PACKING_ASSEMBLY,
  STORE_RGS,
} from "./archetypes";
import {
  type CartonFitment,
  fitmentChanged,
  inheritFromFitment,
  previewGrossCartonWeightKg,
  toDraft,
  validateFitmentDraft,
} from "./cartonFitment";
import { classifyContractError } from "./contractClient";
import { isFieldVisible, type VisibilityContext, visibleFieldKeys } from "./fieldVisibility";
import { type BomComponent, previewHamperBilling } from "./hamperGst";

const ctx = (over: Partial<VisibilityContext> = {}): VisibilityContext => ({
  archetype: "loose_countable",
  storageModes: ["ambient"],
  showAltStorage: false,
  exportEnabled: false,
  ...over,
});

describe("archetype cascades", () => {
  it("maps families to archetypes", () => {
    expect(archetypeFromFamily("countable_bulk_sweets")).toBe("loose_countable");
    expect(archetypeFromFamily("non_countable_bulk")).toBe("nuts_dragees_mixes");
    expect(archetypeFromFamily("gift_boxes")).toBe("luxury_gifting");
    expect(archetypeFromFamily("")).toBeNull();
  });

  it("loose/countable defaults: RGS, 5%, vegetarian, 111/666/888 → 4/6/10", () => {
    const d = archetypeDefaults("loose_countable");
    expect([d.main_department, d.gst_rate, d.dietary_type]).toEqual([STORE_RGS, "5", "vegetarian"]);
    expect(d.primary_pack_presets).toEqual(["111", "666", "888"]);
    expect(cartonCountForPack("loose_countable", "111")).toBe(4);
    expect(cartonCountForPack("loose_countable", "666")).toBe(6);
    expect(cartonCountForPack("loose_countable", "888")).toBe(10);
    expect(cartonCountForPack("loose_countable", "999")).toBeNull();
    expect(cartonCountForPack("retail_ready", "111")).toBeNull();
  });

  it("nuts/retail/packaging/hamper presets and stores", () => {
    expect(archetypeDefaults("nuts_dragees_mixes").primary_pack_presets).toEqual([
      "Jar",
      "Pouch",
      "Tub",
      "Packet",
    ]);
    expect(archetypeDefaults("nuts_dragees_mixes").carton_fitment_selector).toBe(true);
    expect(archetypeDefaults("retail_ready").primary_pack_presets).toContain("Maapet Container");
    expect(archetypeDefaults("packaging_decoration").main_department).toBe(STORE_PACKING_ASSEMBLY);
    expect(archetypeDefaults("packaging_decoration").gst_chips).toEqual([5, 18, 40]);
    expect(archetypeDefaults("luxury_gifting").main_department).toBe(STORE_PACKING_ASSEMBLY);
    expect(archetypeDefaults("semi_processed").multi_storage_modes).toBe(true);
  });

  it("keeps defaults soft-locked until explicitly overridden", () => {
    const base = {
      archetype: "loose_countable" as const,
      overridden: new Set<never>(),
      overrides: new Map(),
    };
    const locked = resolveCascade(base);
    expect(locked.values.gst_rate).toBe("5");
    expect(locked.locked.has("gst_rate")).toBe(true);
    const over = resolveCascade({
      archetype: "loose_countable",
      overridden: new Set(["gst_rate"]),
      overrides: new Map([["gst_rate", "18"]]),
    });
    expect(over.values.gst_rate).toBe("18");
    expect(over.locked.has("gst_rate")).toBe(false);
    expect(over.values.dietary_type).toBe("vegetarian");
  });
});

describe("Zero-NA visibility", () => {
  const FOOD = [
    "fssai",
    "ingredients",
    "allergens",
    "nutrition",
    "dietary_type",
    "shelf_life",
    "storage_temp",
    "piece_weight_g",
    "pieces_per_kg",
    "kg_per_primary_pack",
  ] as const;

  it("hides every food field for non-edible packaging", () => {
    const c = ctx({ archetype: "packaging_decoration" });
    for (const k of FOOD) expect(isFieldVisible(c, k)).toBe(false);
    expect(isFieldVisible(c, "pieces_per_primary_pack")).toBe(false);
    expect(isFieldVisible(c, "gst_chips")).toBe(true);
    expect(isFieldVisible(c, "quotation_cost")).toBe(true);
  });

  it("hides piece fields for nuts, dragees and mixes but keeps weight and food facts", () => {
    const c = ctx({ archetype: "nuts_dragees_mixes" });
    for (const k of ["piece_weight_g", "pieces_per_kg", "pieces_per_primary_pack"] as const)
      expect(isFieldVisible(c, k)).toBe(false);
    for (const k of ["fssai", "shelf_life", "kg_per_primary_pack", "carton_fitment"] as const)
      expect(isFieldVisible(c, k)).toBe(true);
  });

  it("shows piece fields for loose countable sweets", () => {
    const c = ctx();
    for (const k of ["piece_weight_g", "pieces_per_kg", "pieces_per_primary_pack"] as const)
      expect(isFieldVisible(c, k)).toBe(true);
  });

  it("hides chilled/frozen specs on ambient-only items until a mode is added", () => {
    expect(isFieldVisible(ctx(), "chilled_spec")).toBe(false);
    expect(isFieldVisible(ctx(), "frozen_spec")).toBe(false);
    expect(isFieldVisible(ctx({ storageModes: ["ambient", "chilled"] }), "chilled_spec")).toBe(
      true,
    );
    expect(isFieldVisible(ctx({ storageModes: ["ambient", "chilled"] }), "frozen_spec")).toBe(
      false,
    );
  });

  it("hides pallet fields unless export is enabled", () => {
    expect(isFieldVisible(ctx(), "pallet")).toBe(false);
    expect(isFieldVisible(ctx({ exportEnabled: true }), "pallet")).toBe(true);
  });

  it("only semi-processed shows multi-mode storage and pack code; only hampers show BOM/billing", () => {
    expect(isFieldVisible(ctx({ archetype: "semi_processed" }), "storage_modes")).toBe(true);
    expect(isFieldVisible(ctx({ archetype: "semi_processed" }), "pack_code")).toBe(true);
    expect(isFieldVisible(ctx(), "storage_modes")).toBe(false);
    expect(isFieldVisible(ctx({ archetype: "luxury_gifting" }), "hamper_bom")).toBe(true);
    expect(isFieldVisible(ctx(), "hamper_bom")).toBe(false);
    expect(isFieldVisible(ctx({ archetype: "luxury_gifting" }), "dietary_type")).toBe(false);
    expect(visibleFieldKeys(ctx()).includes("gst_chips")).toBe(false);
  });
});

const comp = (over: Partial<BomComponent> = {}): BomComponent => ({
  key: "k",
  childSku: "SKU",
  qty: 1,
  cost: 10,
  componentMrp: 20,
  isPrimaryFoodPack: false,
  mustBePremade: false,
  exportFlag: "standard",
  gstOverride: null,
  childGstRate: 5,
  hsn: "1905",
  ...over,
});

describe("hamper GST preview (mirrors Core hamper_billing_summary_v1)", () => {
  it("itemized: 5% food + primary food pack vs 18% outer box", () => {
    const p = previewHamperBilling(
      [
        comp({ key: "a", childGstRate: 5, hsn: "1905" }),
        comp({ key: "b", isPrimaryFoodPack: true, childGstRate: 18, hsn: "1905" }),
        comp({ key: "box", childGstRate: 18, hsn: "4819" }),
      ],
      "itemized_by_gst",
    );
    expect(p.buckets).toEqual([
      { rate: 18, hsn: "4819", components: 1 },
      { rate: 5, hsn: "1905", components: 2 },
    ]);
    expect(p.warnings).toEqual([]);
  });

  it("combined single line applies the highest rate and warns", () => {
    const p = previewHamperBilling(
      [comp({ childGstRate: 5 }), comp({ key: "box", childGstRate: 18, hsn: "4819" })],
      "combined_single_line",
    );
    expect(p.combinedRate).toBe(18);
    expect(p.buckets).toEqual([{ rate: 18, hsn: null, components: 2 }]);
    expect(p.warnings).toEqual(["COMBINED_SINGLE_LINE_APPLIES_HIGHEST_GST"]);
  });

  it("flags INCOMPLETE_COMPONENT_GST_RATE and refuses a combined rate when any rate is unknown", () => {
    const p = previewHamperBilling(
      [comp({ childGstRate: 5 }), comp({ key: "x", childGstRate: null })],
      "combined_single_line",
    );
    expect(p.warnings).toEqual(["INCOMPLETE_COMPONENT_GST_RATE"]);
    expect(p.combinedRate).toBeNull();
  });

  it("override beats the primary-food-pack 5% default", () => {
    const p = previewHamperBilling(
      [comp({ isPrimaryFoodPack: true, gstOverride: 12, childGstRate: 18 })],
      "itemized_by_gst",
    );
    expect(p.buckets[0].rate).toBe(12);
  });
});

const fit: CartonFitment = {
  id: "f1",
  fitment_code: "C1",
  version: 1,
  label: "Small",
  length_cm: 30,
  width_cm: 20,
  height_cm: 10,
  empty_carton_weight_kg: 0.5,
  cartons_per_pallet: 80,
  pack_code: "A8",
  status: "active",
};

describe("carton fitment", () => {
  it("inherits dimensions, empty weight and cartons per pallet", () => {
    expect(inheritFromFitment(fit)).toMatchObject({
      carton_fitment_id: "f1",
      length_cm: 30,
      empty_carton_weight_kg: 0.5,
      cartons_per_pallet: 80,
    });
  });

  it("detects edits and validates a proposal", () => {
    const base = toDraft(fit);
    expect(fitmentChanged(base, { ...base })).toBe(false);
    expect(fitmentChanged(base, { ...base, length_cm: 31 })).toBe(true);
    expect(validateFitmentDraft(base)).toEqual({ ok: true });
    const bad = validateFitmentDraft({ ...base, length_cm: 0, pack_code: "bad code" });
    expect(bad.ok).toBe(false);
    expect(validateFitmentDraft({ ...base, empty_carton_weight_kg: Number.NaN }).ok).toBe(false);
  });

  it("previews gross carton weight with and without an override", () => {
    const i = {
      packsPerMasterCarton: 6,
      grossWeightPerPackKg: 0.55,
      emptyCartonWeightKg: 0.5,
      overrideKg: null,
    };
    expect(previewGrossCartonWeightKg(i)).toBe(3.8);
    expect(previewGrossCartonWeightKg({ ...i, overrideKg: 4 })).toBe(4);
    expect(previewGrossCartonWeightKg({ ...i, packsPerMasterCarton: null })).toBeNull();
    expect(previewGrossCartonWeightKg({ ...i, packsPerMasterCarton: Number.NaN })).toBeNull();
  });
});

describe("classifyContractError", () => {
  it("maps a missing function to unavailable (fail closed)", () => {
    expect(classifyContractError({ message: "Could not find the function public.x" }).code).toBe(
      "unavailable",
    );
  });
  it("maps permission and constraint errors", () => {
    expect(classifyContractError({ message: "FITMENT_WRITE_FORBIDDEN", code: "42501" }).code).toBe(
      "forbidden",
    );
    expect(classifyContractError({ message: "dup", code: "23505" }).code).toBe("invalid");
    expect(classifyContractError({ message: "boom" }).code).toBe("error");
  });
});
