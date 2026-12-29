import { describe, expect, it } from "vitest";
import { buildFastCreateGroupedDraftPayload } from "./saveFastCreateProduct";

const sku = {
  sku: "OAS-AS-BKL-ASS-RBOX-0001",
  codes: {
    division_code: "AS",
    category_code: "BKL",
    subcategory_code: "ASS",
    packaging_code: "RBOX",
  },
};
const suggestions = { aliases: [], whatsappKeywords: [], searchKeywords: [] };

const identity = (description: string, shortDescription: string) =>
  buildFastCreateGroupedDraftPayload(
    { product_name: "Box", description, short_description: shortDescription },
    null,
    suggestions as never,
    sku as never,
  ).identity as Record<string, unknown>;

describe("Fast Create description", () => {
  it("does not submit the reminder to write one as the description", () => {
    const result = identity(
      "Box is listed under Bulk Sweets. Add authoritative product description for fuller copy.",
      "Box — Bulk Sweets.",
    );
    expect(result.description).toBeNull();
    expect(result.short_description).toBeNull();
  });

  it("submits a description a person wrote", () => {
    const result = identity("Pistachio baklawa, 12 pieces.", "12 pieces");
    expect(result).toMatchObject({
      description: "Pistachio baklawa, 12 pieces.",
      short_description: "12 pieces",
    });
  });
});
