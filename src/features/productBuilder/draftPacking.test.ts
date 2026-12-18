import { describe, expect, it } from "vitest";
import { readBuilderDraft, serializeBuilderDraft } from "./draftPacking";

describe("Full Editor draft packing", () => {
  it.each([4, 6, 10])("reloads %i packs and both cold storage states", (count) => {
    const inputs = { cartonCount: String(count), storageModes: ["chilled", "frozen"] };
    const saved = serializeBuilderDraft(inputs);
    const payload = JSON.parse(
      JSON.stringify({
        packing: { content_quantity: { value: 12, unit: "pcs" }, ...saved.packing },
        product_builder: saved.productBuilder,
      }),
    );
    expect(payload.packing.packs_per_master_carton).toBe(count);
    expect(readBuilderDraft(payload)).toEqual(inputs);
  });

  it("leaves absent values out and rejects fractional carton counts", () => {
    expect(serializeBuilderDraft({ cartonCount: "" })).toEqual({ packing: {}, productBuilder: {} });
    expect(() => serializeBuilderDraft({ cartonCount: "4.5" })).toThrow("positive whole number");
  });
});
