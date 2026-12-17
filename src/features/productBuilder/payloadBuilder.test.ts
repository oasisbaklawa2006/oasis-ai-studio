import { describe, expect, it } from "vitest";
import { cascadeDefaults, piecesForPackType } from "./archetypeCascade";
import {
  buildBomBuilderColumns,
  buildMediaAudiencePayload,
  buildProductBuilderPayload,
  withProductBuilder,
} from "./buildProductBuilderPayload";
import { previewGrossCartonWeightKg } from "./coreRpc";
import { previewHamperBilling } from "./hamperBilling";
import { isFieldVisible } from "./visibility";

describe("buildProductBuilderPayload", () => {
  it("returns null so existing payloads stay unchanged when nothing was entered", () => {
    expect(buildProductBuilderPayload({})).toBeNull();
    expect(buildProductBuilderPayload({ order_moq_value: "  ", dietary_type: "" })).toBeNull();
    const base = { identity: { product_name: "x" } };
    expect(withProductBuilder(base, {})).toBe(base);
  });

  it("emits the exact Core key names and never persists N/A placeholders", () => {
    const out = buildProductBuilderPayload({
      usage_scope: "internal_only",
      storage_modes: ["frozen", "chilled", "frozen"],
      storage_specs: [
        {
          mode: "frozen",
          shelf_life_days: "90",
          temp_min_c: "-22",
          temp_max_c: "-18",
          handling_instructions: "N/A",
        },
      ],
      dietary_type: "vegan",
      order_moq_value: "5",
      order_moq_uom: "kg",
      dispatch_min_qty: "2",
      dispatch_min_uom: "carton",
      gross_weight_per_pack_kg: "1.2",
      gross_carton_weight_kg: "25",
      hamper_billing_mode: "combined_single_line",
      carton_fitment_code: "FIT-1",
    });
    expect(out).toEqual({
      usage_scope: "internal_only",
      storage_modes: ["frozen", "chilled"],
      storage_specs: [{ mode: "frozen", shelf_life_days: 90, temp_min_c: -22, temp_max_c: -18 }],
      dietary_type: "vegan",
      order_moq_value: 5,
      order_moq_uom: "kg",
      dispatch_min_qty: 2,
      dispatch_min_uom: "carton",
      gross_weight_per_pack_kg: 1.2,
      gross_carton_weight_kg: 25,
      hamper_billing_mode: "combined_single_line",
      carton_fitment_code: "FIT-1",
    });
  });

  it("prefers a fitment id over a code and rejects bad ids", () => {
    const id = "b4400000-0000-4000-8000-0000000000f1";
    expect(
      buildProductBuilderPayload({ carton_fitment_id: id, carton_fitment_code: "FIT-1" }),
    ).toEqual({ carton_fitment_id: id });
    expect(() => buildProductBuilderPayload({ carton_fitment_id: "nope" })).toThrow(/valid id/);
  });

  it("rejects what Core's constraints would reject, before submit", () => {
    expect(() => buildProductBuilderPayload({ usage_scope: "hidden" as never })).toThrow(
      /Usage scope/,
    );
    expect(() => buildProductBuilderPayload({ order_moq_value: "5" })).toThrow(/together/);
    expect(() => buildProductBuilderPayload({ dispatch_min_uom: "carton" })).toThrow(/together/);
    expect(() =>
      buildProductBuilderPayload({ order_moq_value: "-1", order_moq_uom: "kg" }),
    ).toThrow(/positive/);
    expect(() =>
      buildProductBuilderPayload({
        storage_modes: ["ambient"],
        storage_specs: [{ mode: "frozen", shelf_life_days: "5" }],
      }),
    ).toThrow(/enabled/);
    expect(() =>
      buildProductBuilderPayload({
        storage_modes: ["frozen"],
        storage_specs: [{ mode: "frozen", temp_min_c: "5", temp_max_c: "1" }],
      }),
    ).toThrow(/Minimum temperature/);
  });
});

describe("media + BOM columns", () => {
  it("validates audience and slot and omits blanks", () => {
    expect(buildMediaAudiencePayload({})).toEqual({});
    expect(
      buildMediaAudiencePayload({ audience: "internal_only", slot_type: "label_proof" }),
    ).toEqual({ audience: "internal_only", slot_type: "label_proof" });
    expect(() => buildMediaAudiencePayload({ audience: "public" })).toThrow(/audience/i);
  });

  it("builds only the BOM columns that were filled", () => {
    expect(buildBomBuilderColumns({})).toEqual({});
    expect(
      buildBomBuilderColumns({
        net_content_weight_kg: "0.25",
        must_be_premade: true,
        is_primary_food_pack: false,
        export_material_flag: "live_plant",
        tax_hsn_override: "19059090",
        tax_gst_rate_override: "5",
      }),
    ).toEqual({
      net_content_weight_kg: 0.25,
      must_be_premade: true,
      is_primary_food_pack: false,
      export_material_flag: "live_plant",
      tax_hsn_override: "19059090",
      tax_gst_rate_override: 5,
    });
    expect(() => buildBomBuilderColumns({ tax_gst_rate_override: "7" })).toThrow(/GST override/);
    expect(() => buildBomBuilderColumns({ tax_hsn_override: "ab" })).toThrow(/HSN/);
  });
});

describe("archetype cascades and zero-NA visibility", () => {
  it("cascades RGS food defaults without overwriting operator input", () => {
    expect(cascadeDefaults("rgs_edible", null, {})).toMatchObject({
      main_department: "ready_goods_store",
      gst_rate: "5",
      dietary_type: "vegetarian",
    });
    expect(
      cascadeDefaults("rgs_edible", null, { gst_rate: "18", dietary_type: "vegan" }),
    ).not.toHaveProperty("gst_rate");
    expect(cascadeDefaults("rgs_edible", null, { dietary_type: "vegan" })).not.toHaveProperty(
      "dietary_type",
    );
  });

  it("maps 111/666/888 to 4/6/10 pieces and ignores other packs", () => {
    expect([piecesForPackType("111"), piecesForPackType("666"), piecesForPackType("888")]).toEqual([
      4, 6, 10,
    ]);
    expect(piecesForPackType("Box")).toBeNull();
    expect(cascadeDefaults("rgs_edible", "666", {}).pcs_per_pack).toBe("6");
    expect(cascadeDefaults("rgs_edible", "666", { pcs_per_pack: "8" })).not.toHaveProperty(
      "pcs_per_pack",
    );
  });

  it("never renders dietary type for non-edibles", () => {
    expect(isFieldVisible("rgs_edible", "dietary_type")).toBe(true);
    expect(isFieldVisible("packaging_material", "dietary_type")).toBe(false);
    expect(isFieldVisible("hamper", "dietary_type")).toBe(false);
    expect(isFieldVisible("hamper", "hamper_billing_mode")).toBe(true);
    expect(isFieldVisible("rgs_edible", "hamper_billing_mode")).toBe(false);
  });
});

describe("hamper billing preview", () => {
  const food = {
    name: "Baklawa box",
    quantity: 2,
    mrp: 500,
    gst_rate: 18,
    hsn_code: "19059090",
    is_primary_food_pack: true,
  };
  const decor = { name: "Ribbon", quantity: 1, mrp: 100, gst_rate: 18, hsn_code: "5806" };

  it("groups itemized lines by GST rate with the food pack at 5%", () => {
    const p = previewHamperBilling("itemized_by_gst", [food, decor]);
    expect(p.groups.map((g) => [g.gst_rate, g.component_count, g.mrp_total])).toEqual([
      [5, 1, 1000],
      [18, 1, 100],
    ]);
    expect(p.mrp_total).toBe(1100);
    expect(p.warnings).toEqual([]);
    expect(p.blocked).toBe(false);
  });

  it("combined single line applies the highest rate and always warns", () => {
    const p = previewHamperBilling("combined_single_line", [food, decor]);
    expect(p.groups).toHaveLength(1);
    expect(p.groups[0].gst_rate).toBe(18);
    expect(p.warnings).toEqual(["COMBINED_SINGLE_LINE_APPLIES_HIGHEST_GST"]);
  });

  it("an unknown component rate blocks the preview instead of understating GST", () => {
    const unknown = { name: "Mystery", quantity: 1, mrp: 50 };
    const combined = previewHamperBilling("combined_single_line", [food, unknown]);
    expect(combined.groups[0].gst_rate).toBeNull();
    expect(combined.warnings).toEqual(["INCOMPLETE_COMPONENT_GST_RATE"]);
    expect(combined.blocked).toBe(true);
    expect(previewHamperBilling("itemized_by_gst", [food, unknown]).blocked).toBe(true);
    expect(previewHamperBilling("combined_single_line", []).blocked).toBe(true);
  });

  it("a BOM override beats the food-pack default and the component's own rate", () => {
    const p = previewHamperBilling("itemized_by_gst", [{ ...food, tax_gst_rate_override: 12 }]);
    expect(p.groups[0].gst_rate).toBe(12);
  });
});

describe("gross carton weight preview", () => {
  it("matches Core: qty × pack weight + empty carton, tiny weights stay positive", () => {
    expect(previewGrossCartonWeightKg(10, 1.2, 0.7)).toBe(12.7);
    expect(previewGrossCartonWeightKg(1, 0.0004, 0)).toBeGreaterThan(0);
    expect(previewGrossCartonWeightKg(null, 1.2, 0.7)).toBeNull();
  });
});

describe("save wiring", () => {
  it("adds product_builder to a grouped draft payload only when fields were entered", async () => {
    const { withProductBuilder } = await import("./buildProductBuilderPayload");
    const base = { identity: { product_name: "x" } };
    expect(withProductBuilder(base, { usage_scope: "sellable" })).toEqual({
      identity: { product_name: "x" },
      product_builder: { usage_scope: "sellable" },
    });
    expect(withProductBuilder(base, {})).toBe(base);
  });
});
