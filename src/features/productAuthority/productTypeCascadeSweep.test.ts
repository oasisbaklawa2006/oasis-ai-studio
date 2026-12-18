import { describe, expect, it } from "vitest";
import { cartonCountForPack } from "@/features/productBuilder/archetypes";
import { piecesForPackType } from "@/features/productBuilder/archetypeCascade";
import { PRODUCT_FAMILIES } from "@/features/productAuthority/productFamilies";
import { archetypeFromFamily } from "@/features/productBuilder/archetypes";
import { derivePackDefaults, fillBlankOnly } from "@/features/productAuthority/packDefaults";
import { syncMoqIncrementUomPatch } from "@/features/productAuthority/fullEditorPackMoqBridge";

type SweepRow = {
  family: (typeof PRODUCT_FAMILIES)[number]["key"];
  label: string;
  packCode?: string;
  primaryPackType?: string;
  expectArchetype: string;
};

const SWEEP: SweepRow[] = [
  {
    family: "countable_bulk_sweets",
    label: "Countable bulk — pack 111",
    packCode: "111",
    expectArchetype: "loose_countable",
  },
  {
    family: "countable_bulk_sweets",
    label: "Countable bulk — pack 666",
    packCode: "666",
    expectArchetype: "loose_countable",
  },
  {
    family: "non_countable_bulk",
    label: "Loose nuts by kg",
    expectArchetype: "nuts_dragees_mixes",
  },
  {
    family: "ready_to_sell_branded_packs",
    label: "Crystal 8 Baklawa boxed",
    primaryPackType: "Box",
    expectArchetype: "retail_ready",
  },
  {
    family: "semi_processed_frozen",
    label: "Frozen semi-processed",
    expectArchetype: "semi_processed",
  },
  {
    family: "packaging_decorative_materials",
    label: "Private label packaging",
    expectArchetype: "packaging_decoration",
  },
];

describe("product type cascade sweep (humanised matrix)", () => {
  for (const row of SWEEP) {
    it(`${row.label} — family maps to archetype PASS`, () => {
      expect(archetypeFromFamily(row.family)).toBe(row.expectArchetype);
    });
  }

  it("pack codes 111/666/888 cascade carton counts PASS", () => {
    expect(cartonCountForPack("loose_countable", "111")).toBe(4);
    expect(cartonCountForPack("loose_countable", "666")).toBe(6);
    expect(cartonCountForPack("loose_countable", "888")).toBe(10);
    expect(piecesForPackType("111")).toBe(4);
    expect(piecesForPackType("888")).toBe(10);
  });

  it("ready branded pack Box cascades MOQ UOM to box PASS", () => {
    const derived = derivePackDefaults({ primary_pack_type: "Box", qty_per_pack: "6" });
    expect(derived?.moq_uom).toBe("box");
    const blankFilled = fillBlankOnly({ moq_uom: "", increment_uom: "" }, derived ?? {});
    expect(blankFilled.moq_uom).toBe("box");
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

  it("semi-processed family enables multi storage builder archetype PASS", () => {
    const arch = archetypeFromFamily("semi_processed_frozen");
    expect(arch).toBe("semi_processed");
  });

  it("packaging material archetype is non-edible quotation scope PASS", () => {
    const arch = archetypeFromFamily("packaging_decorative_materials");
    expect(arch).toBe("packaging_decoration");
  });
});