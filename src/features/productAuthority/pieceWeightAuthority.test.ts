import { describe, expect, it } from "vitest";
import { dbRowToProductForm, formToDbProductPayload } from "./productSchemaAdapter";

/** Loads a product into the editor and saves it without touching the weight. */
function resave(row: Record<string, unknown>) {
  return formToDbProductPayload(dbRowToProductForm(row, {})).grams_per_piece;
}

describe("piece weight follows Core's column order", () => {
  it("keeps grams_per_piece when the legacy column holds another weight", () => {
    expect(resave({ name: "P", grams_per_piece: 30, weight_per_pc_grams: 25 })).toBe(30);
  });
  it("carries the legacy weight over when grams_per_piece is empty or zero", () => {
    expect(resave({ name: "P", grams_per_piece: null, weight_per_pc_grams: 25 })).toBe(25);
    expect(resave({ name: "P", grams_per_piece: 0, weight_per_pc_grams: 25 })).toBe(25);
  });
  it("leaves the weight empty when neither column has one", () => {
    expect(resave({ name: "P", grams_per_piece: null, weight_per_pc_grams: null })).toBeNull();
  });
});
