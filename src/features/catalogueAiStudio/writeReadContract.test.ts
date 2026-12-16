import { describe, expect, it } from "vitest";
import { formToDbProductPayload } from "@/features/productAuthority/productSchemaAdapter";
import { WRITE_NOT_PERSISTED_MESSAGE, writeFailure } from "@/lib/verifiedWrite";
import { DRAFT_INPUT_COLUMNS } from "./catalogueContentGenerators";
import {
  computeCatalogueProductReadiness,
  READINESS_INPUT_COLUMNS,
} from "./catalogueProductReadiness";
import {
  CATALOGUE_STUDIO_PRODUCT_COLUMNS,
  CATALOGUE_STUDIO_PRODUCT_SELECT,
} from "./catalogueProductSelect";

/** Simulates what PostgREST returns for the Studio's select: only the selected columns survive. */
function asSelectedRow(dbRow: Record<string, unknown>): Record<string, unknown> {
  const source = new Map(Object.entries(dbRow));
  const picked = new Map<string, unknown>(
    CATALOGUE_STUDIO_PRODUCT_COLUMNS.map((col) => [col, source.get(col) ?? null]),
  );
  picked.set("b2b_price", picked.get("price_b2b") ?? null);
  picked.delete("price_b2b");
  return Object.fromEntries(picked);
}

// Mirrors the live Coconut Durum record (OAS-AS-BKL-0025) as read from Production.
const coconutForm = {
  product_name: "Coconut Durum",
  sku: "OAS-AS-BKL-0025",
  description: "Baklawa rolls with coconut.",
  category: "Baklawa",
  subcategory: "Rolls",
  product_class: "bulk_loose_product",
  main_department: "ready_goods_store",
  dimension_l_cm: "32",
  dimension_w_cm: "34",
  dimension_h_cm: "26",
  fixed_carton_required: true,
  carton_qty: "1",
  master_carton_qty: "10",
  carton_uom: "carton",
  master_carton_uom: "tray",
  moq_rule_type: "fixed_min",
  moq_value: "2",
  moq_uom: "tray",
  increment_value: "1",
  increment_uom: "tray",
  mrp: "450",
  net_weight_g: "500",
  pack_size: "500 g",
};

describe("Studio select covers every column the readiness calculators read", () => {
  it("includes all readiness and draft-generator inputs (b2b_price → price_b2b)", () => {
    const selected = new Set(CATALOGUE_STUDIO_PRODUCT_COLUMNS);
    for (const field of [...READINESS_INPUT_COLUMNS, ...DRAFT_INPUT_COLUMNS]) {
      const column = field === "b2b_price" ? "price_b2b" : field;
      expect(selected.has(column), `${column} missing from Studio select`).toBe(true);
    }
    expect(CATALOGUE_STUDIO_PRODUCT_SELECT).not.toMatch(/\bb2b_price\b/);
  });
});

describe("save → read → readiness", () => {
  it("carton dimensions typed in the editor reach carton readiness after a round trip", () => {
    const withoutCarton = formToDbProductPayload({ ...coconutForm });
    const before = computeCatalogueProductReadiness(asSelectedRow(withoutCarton) as never);
    expect(before.categories.find((c) => c.key === "carton_packaging")?.state).not.toBe("pass");

    const saved = formToDbProductPayload({
      ...coconutForm,
      carton_l_cm: "40",
      carton_w_cm: "35",
      carton_h_cm: "30",
    });
    expect(saved.carton_dimensions_cm).toBe("L 40 cm × W 35 cm × H 30 cm");
    const after = computeCatalogueProductReadiness(asSelectedRow(saved) as never);
    expect(after.categories.find((c) => c.key === "carton_packaging")?.state).toBe("pass");
    expect(after.categories.find((c) => c.key === "moq")?.state).toBe("pass");
  });

  it("product dimensions alone never mark the carton complete", () => {
    const saved = formToDbProductPayload({ ...coconutForm });
    expect(saved.product_dimensions_cm).toBe("L 32 cm × W 34 cm × H 26 cm");
    expect(saved.carton_dimensions_cm).toBeNull();
    const result = computeCatalogueProductReadiness(asSelectedRow(saved) as never);
    expect(result.categories.find((c) => c.key === "carton_packaging")?.state).not.toBe("pass");
  });

  it("MOQ and increment fields saved by the editor are visible to the Studio query", () => {
    const saved = formToDbProductPayload({ ...coconutForm });
    const row = asSelectedRow(saved);
    for (const key of [
      "moq_rule_type",
      "increment_value",
      "increment_uom",
      "fixed_carton_required",
      "carton_uom",
      "master_carton_uom",
    ]) {
      expect(new Map(Object.entries(row)).get(key), key).not.toBeNull();
    }
  });
});

describe("verified writes", () => {
  it("reports a blocked (zero-row) update instead of success", () => {
    expect(writeFailure({ data: [], error: null })).toBe(WRITE_NOT_PERSISTED_MESSAGE);
    expect(writeFailure({ data: null, error: null })).toBe(WRITE_NOT_PERSISTED_MESSAGE);
    expect(writeFailure({ data: [{ id: "1" }], error: null })).toBeNull();
    expect(writeFailure({ data: null, error: { message: "boom" } })).toBe("boom");
  });
});
