import { describe, expect, it } from "vitest";
import { type BuilderFields, buildProductColumnsPayload } from "./builderPersistence";

const base: BuilderFields = {
  usageScope: "sellable",
  orderMoqValue: "",
  orderMoqUom: "",
  dispatchMinQty: "",
  dispatchMinUom: "",
  kgPerPrimaryPack: "",
  grossWeightPerPackKg: "",
  grossCartonWeightKg: "",
  grossCartonOverridden: false,
  storageModes: ["ambient"],
  dietaryType: "vegetarian",
  cartonFitmentId: null,
  hamperBillingMode: "itemized_by_gst",
};

describe("buildProductColumnsPayload", () => {
  it("keeps Order MOQ and Dispatch minimum as separate column pairs", () => {
    const r = buildProductColumnsPayload({
      ...base,
      orderMoqValue: "10",
      orderMoqUom: "kg",
      dispatchMinQty: "50",
      dispatchMinUom: "kg",
    });
    expect(r.ok && r.payload).toMatchObject({
      order_moq_value: 10,
      order_moq_uom: "kg",
      dispatch_min_qty: 50,
      dispatch_min_uom: "kg",
    });
  });

  it("rejects half-filled value/UOM pairs and non-positive weights (mirrors Core CHECKs)", () => {
    const r = buildProductColumnsPayload({
      ...base,
      orderMoqValue: "10",
      grossWeightPerPackKg: "0",
    });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.length).toBe(2);
  });

  it("only sends gross carton weight when overridden (otherwise Core computes it)", () => {
    const computed = buildProductColumnsPayload(base);
    expect(computed.ok && "gross_carton_weight_kg" in computed.payload).toBe(false);
    const over = buildProductColumnsPayload({
      ...base,
      grossCartonOverridden: true,
      grossCartonWeightKg: "4.2",
    });
    expect(over.ok && over.payload.gross_carton_weight_kg).toBe(4.2);
  });

  it("carries usage scope, storage modes and fitment", () => {
    const r = buildProductColumnsPayload({
      ...base,
      usageScope: "internal_only",
      storageModes: ["ambient", "frozen"],
      cartonFitmentId: "f1",
    });
    expect(r.ok && r.payload).toMatchObject({
      usage_scope: "internal_only",
      storage_modes: ["ambient", "frozen"],
      carton_fitment_id: "f1",
    });
  });

  it("requires at least one storage mode", () => {
    expect(buildProductColumnsPayload({ ...base, storageModes: [] }).ok).toBe(false);
  });
});

describe("touched-only payloads (never overwrite stored values)", () => {
  it("sends only the touched groups", () => {
    const r = buildProductColumnsPayload(
      { ...base, orderMoqValue: "10", orderMoqUom: "kg" },
      new Set(["order_moq"]),
    );
    expect(r.ok && Object.keys(r.payload).sort()).toEqual(["order_moq_uom", "order_moq_value"]);
  });

  it("sends nothing for untouched usage scope, storage modes, fitment and diet", () => {
    const r = buildProductColumnsPayload(base, new Set(["kg_per_primary_pack"]));
    expect(r.ok && Object.keys(r.payload)).toEqual(["kg_per_primary_pack"]);
  });
});

describe("strict numeric validation", () => {
  it("rejects a blank or non-numeric gross carton weight while override is on", () => {
    for (const bad of ["", "abc"]) {
      const r = buildProductColumnsPayload({
        ...base,
        grossCartonOverridden: true,
        grossCartonWeightKg: bad,
      });
      expect(r.ok).toBe(false);
    }
  });

  it("rejects non-numeric text instead of treating it as blank", () => {
    const r = buildProductColumnsPayload({
      ...base,
      kgPerPrimaryPack: "12x",
      orderMoqValue: "abc",
      orderMoqUom: "kg",
    });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.length).toBe(2);
  });
});
