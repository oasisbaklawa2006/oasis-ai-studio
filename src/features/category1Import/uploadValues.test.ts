import { describe, expect, it } from "vitest";
import { buildCategory1DraftPayload } from "./buildDraftPayload";
import { mapRawRowToCategory1 } from "./columnMapping";
import { validateCategory1Row } from "./validate";

const base = {
  product_name: "Test sweet",
  category: "Arabic Sweets",
  b2b_price: "750",
  gst_rate: "5",
  primary_uom: "kg",
};
const read = (cells: Record<string, string>) =>
  mapRawRowToCategory1({ ...base, ...cells }, 1, "file");
const errors = (cells: Record<string, string>) =>
  validateCategory1Row(read(cells))
    .filter((issue) => issue.level === "error")
    .map((issue) => issue.message);
const warnings = (cells: Record<string, string>) =>
  validateCategory1Row(read(cells))
    .filter((issue) => issue.level === "warning")
    .map((issue) => issue.code);
const payload = (cells: Record<string, string>) =>
  buildCategory1DraftPayload({ row: read(cells), batchId: "b", fileName: "f.xlsx" });

describe("values typed the way people type them", () => {
  it.each(["₹750", "750/-", "Rs. 750", "INR 750", "1,750"])("reads the price %s", (typed) => {
    expect(read({ b2b_price: typed }).b2b_price).toBe(Number(typed.replace(/\D/g, "")));
    expect(errors({ b2b_price: typed })).toEqual([]);
  });

  it("reads a GST rate with a percent sign", () => {
    expect(read({ gst_rate: "5%" }).gst_rate).toBe(5);
  });

  it.each([
    ["b2b_price", "750 per kg"],
    ["mrp", "nine hundred"],
    ["moq", "3 kg"],
    ["shelf_life_days", "6 months"],
    ["piece_weight_g", "30 g"],
    ["net_weight_g", "250 gm"],
    ["gross_weight_g", "1,2 kg"],
    ["qty_per_pack", "12 pcs"],
  ])("blocks %s = %s instead of saving it blank", (column, typed) => {
    expect(errors({ [column]: typed }).join(" ")).toContain(typed);
  });

  it("blocks a GST rate that Excel turned into a fraction", () => {
    expect(errors({ gst_rate: "0.05" }).join(" ")).toContain("5");
  });
});

describe("HSN codes", () => {
  it("restores the leading zero Excel removes", () => {
    expect(read({ hsn_code: "8029000" }).hsn_code).toBe("08029000");
    expect(read({ hsn_code: "902" }).hsn_code).toBe("0902");
  });
  it("ignores spaces and dots", () => {
    expect(read({ hsn_code: "2106 90.99" }).hsn_code).toBe("21069099");
  });
  it.each(["21", "210690999", "abc"])("blocks %s", (typed) => {
    expect(errors({ hsn_code: typed }).join(" ")).toContain("HSN");
  });
});

describe("departments and units", () => {
  it("accepts the names shown on screen", () => {
    const row = read({
      main_department: "Ready Goods Store",
      production_department: "Chocolates & Confectionery",
    });
    expect(row.main_department).toBe("ready_goods_store");
    expect(row.production_department).toBe("chocolates_confectionery");
  });

  it.each(["dates", "semi_prepared"])("accepts the %s production department", (department) => {
    expect(errors({ production_department: department })).toEqual([]);
    expect(warnings({ production_department: department })).toEqual([]);
  });

  it("blocks a production department the database would refuse, whatever the store", () => {
    expect(errors({ production_department: "Kitchen 2" }).join(" ")).toContain("Kitchen 2");
  });

  it.each([
    ["Kg", "kg"],
    ["KGS", "kg"],
    ["gm", "grams"],
    ["Gms", "grams"],
    ["Pc", "pcs"],
    ["Pieces", "pcs"],
    ["Box", "box"],
  ])("saves the unit %s as %s", (typed, saved) => {
    expect(read({ primary_uom: typed, moq_uom: typed }).primary_uom).toBe(saved);
    expect(read({ moq_uom: typed }).moq_uom).toBe(saved);
  });

  it("says when a price or minimum order will not be proposed for want of a unit", () => {
    expect(warnings({ primary_uom: "" })).toContain("missing_price_unit");
    expect(warnings({ moq: "3" })).toContain("missing_moq_unit");
  });
});

describe("pieces in a pack", () => {
  it("sends a counted pack so approval saves it", () => {
    const sent = payload({ pack_uom: "Box", qty_per_pack: "12", qty_content_uom: "Pcs" });
    expect(sent.packing.content_quantity).toEqual({ value: 12, unit: "pcs" });
  });
  it("sends none for a part piece or a weight", () => {
    expect(payload({ qty_per_pack: "1.5", qty_content_uom: "pcs" }).packing).not.toHaveProperty(
      "content_quantity",
    );
    expect(payload({ qty_per_pack: "500", qty_content_uom: "g" }).packing).not.toHaveProperty(
      "content_quantity",
    );
  });
});
