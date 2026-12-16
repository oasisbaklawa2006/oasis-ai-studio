import { describe, expect, it } from "vitest";
import { DRAFT_INPUT_COLUMNS } from "./catalogueContentGenerators";
import { READINESS_INPUT_COLUMNS } from "./catalogueProductReadiness";
import {
  CATALOGUE_STUDIO_PRODUCT_COLUMNS,
  CATALOGUE_STUDIO_PRODUCT_SELECT,
} from "./catalogueProductSelect";

describe("catalogue Studio product select", () => {
  it("includes every column the readiness and draft calculators read", () => {
    const selected = new Set(CATALOGUE_STUDIO_PRODUCT_COLUMNS);
    for (const field of [...READINESS_INPUT_COLUMNS, ...DRAFT_INPUT_COLUMNS]) {
      const column = field === "b2b_price" ? "price_b2b" : field;
      expect(selected.has(column), column).toBe(true);
    }
  });

  it("reads price_b2b (the real column), never the non-existent b2b_price", () => {
    expect(CATALOGUE_STUDIO_PRODUCT_COLUMNS).toContain("price_b2b");
    expect(CATALOGUE_STUDIO_PRODUCT_COLUMNS).not.toContain("b2b_price");
  });

  it("lists each column once and joins them for PostgREST", () => {
    expect(new Set(CATALOGUE_STUDIO_PRODUCT_COLUMNS).size).toBe(
      CATALOGUE_STUDIO_PRODUCT_COLUMNS.length,
    );
    expect(CATALOGUE_STUDIO_PRODUCT_SELECT).toBe(CATALOGUE_STUDIO_PRODUCT_COLUMNS.join(", "));
  });
});
