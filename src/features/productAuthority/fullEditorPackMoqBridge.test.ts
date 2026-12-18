import { describe, expect, it } from "vitest";
import {
  builderOrderMoqFromForm,
  getPrimaryPackPreview,
  migrateMoqUomOnPackChange,
  patchMoqUomsOnPackUomChange,
  shouldDefaultMoqUomToPack,
  syncMoqIncrementUomPatch,
  validateMoqAgainstPrimaryPacking,
} from "./fullEditorPackMoqBridge";

describe("fullEditorPackMoqBridge", () => {
  it("preview uses qty_per_pack even when pcs_per_pack is stale", () => {
    const preview = getPrimaryPackPreview({
      primary_pack_type: "Box",
      primary_pack_uom: "box",
      qty_per_pack: "6",
      pcs_per_pack: "96",
      qty_content_uom: "pcs",
    });
    expect(preview).toBe("1 box = 6 pcs");
  });

  it("preview is empty when primary pack is NA", () => {
    expect(
      getPrimaryPackPreview({
        primary_pack_type: "NA",
        primary_pack_uom: "box",
        qty_per_pack: "6",
        qty_content_uom: "pcs",
      }),
    ).toBe("");
  });

  it("syncs stray kg MOQ to box packing", () => {
    expect(
      syncMoqIncrementUomPatch({
        primary_pack_type: "Box",
        primary_pack_uom: "box",
        primary_uom: "box",
        moq_uom: "kg",
        increment_uom: "kg",
      }),
    ).toEqual({ moq_uom: "box", increment_uom: "box" });
  });

  it("shouldDefaultMoqUomToPack detects kg on packed goods", () => {
    expect(shouldDefaultMoqUomToPack("kg", "box")).toBe(true);
    expect(shouldDefaultMoqUomToPack("box", "box")).toBe(false);
    expect(shouldDefaultMoqUomToPack("", "jar")).toBe(true);
  });

  it("blocks pack MOQ when primary packing is NA", () => {
    const r = validateMoqAgainstPrimaryPacking({
      primary_pack_type: "NA",
      moq_value: "1",
      moq_uom: "box",
    });
    expect(r.ok).toBe(false);
  });

  it("blocks MOQ UOM mismatch with pack UOM", () => {
    const r = validateMoqAgainstPrimaryPacking({
      primary_pack_type: "Box",
      primary_pack_uom: "box",
      moq_value: "6",
      moq_uom: "kg",
    });
    expect(r.ok).toBe(false);
  });

  it("does not re-default pack UOMs from retained primary_uom when packing is NA", () => {
    expect(
      syncMoqIncrementUomPatch({
        primary_pack_type: "NA",
        primary_uom: "box",
        moq_uom: "",
        increment_uom: "",
      }),
    ).toEqual({});
  });

  it("migrates aligned MOQ UOM when pack UOM changes box to jar", () => {
    expect(
      patchMoqUomsOnPackUomChange({ moq_uom: "box", increment_uom: "box" }, "box", "jar"),
    ).toEqual({ moq_uom: "jar", increment_uom: "jar" });
    expect(migrateMoqUomOnPackChange("box", "jar", "pcs")).toBeUndefined();
  });

  it("prefers form MOQ over builder kg default for packed product", () => {
    const merged = builderOrderMoqFromForm(
      {
        primary_pack_type: "Box",
        primary_pack_uom: "box",
        moq_value: "6",
        moq_uom: "box",
      },
      { value: "1", uom: "kg" },
    );
    expect(merged).toEqual({ value: "6", uom: "box" });
  });
});
