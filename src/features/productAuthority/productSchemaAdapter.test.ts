import { describe, expect, it } from "vitest";
import { splitPaVisualSopFromNotes } from "@/features/paVisualSop/paVisualSopBridge";
import { formToDbProductPayload } from "./productSchemaAdapter";

describe("product schema adapter SOP identity", () => {
  it.each([
    {
      name: "existing product",
      id: "existing-id",
      product_id: "fallback-id",
      expected: "existing-id",
    },
    {
      name: "duplicate with cleared id",
      id: null,
      product_id: "duplicate-id",
      expected: "duplicate-id",
    },
  ])("serializes the correct product ID for $name", ({ id, product_id, expected }) => {
    const payload = formToDbProductPayload({
      id,
      product_id,
      sku: "OAS-SOP",
      product_name: "SOP product",
      pa_visual_sop: {
        schema: "pa_visual_sop_v1",
        sku: "OLD-SKU",
        product_id: "old-id",
        slots: [{ key: "empty_box", image_url: "https://cdn.test/empty.jpg" }],
      },
    });
    const { paVisualSop } = splitPaVisualSopFromNotes(payload.operational_notes);
    expect(paVisualSop?.sku).toBe("OAS-SOP");
    expect(paVisualSop?.product_id).toBe(expected);
  });
});
