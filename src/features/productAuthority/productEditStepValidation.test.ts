import { describe, expect, it } from "vitest";
import { validateProductEditStep } from "./productEditStepValidation";

describe("product edit step validation", () => {
  it("blocks identity progression without name and family", () => {
    const result = validateProductEditStep("identity", {
      product_name: "",
      product_class: "",
      category: "",
    });
    expect(result.ok).toBe(false);
    expect(result.issues.length).toBeGreaterThanOrEqual(2);
  });

  it("allows identity when product_type is set without category", () => {
    const result = validateProductEditStep("identity", {
      product_name: "Test",
      product_class: "baklawa",
      category: "",
      product_type: "gift_pack",
    });
    expect(result.ok).toBe(true);
  });

  it("requires complete L/W/H when any shipping dimension is set", () => {
    const result = validateProductEditStep("dimensions", {
      dimension_l_cm: "10",
      dimension_w_cm: "",
      dimension_h_cm: "",
    });
    expect(result.ok).toBe(false);
  });
});
