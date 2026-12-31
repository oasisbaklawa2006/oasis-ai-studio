import { beforeEach, describe, expect, it, vi } from "vitest";
import { mapRawRowToCategory1 } from "./columnMapping";
import { buildUpdatePayload, submitRuleDrafts } from "./updateExisting";

const submit = vi.fn(async (_input: Record<string, unknown>) => ({ ok: true, message: "" }));
const rules = new Map<string, unknown[]>();

vi.mock("@/features/catalogueDrafts/draftService", () => ({
  submitCatalogueDraft: (input: Record<string, unknown>) => submit(input),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (table: string) => {
      const query = {
        select: () => query,
        eq: () => query,
        order: async () => ({ data: rules.get(table) ?? [], error: null }),
      };
      return query;
    },
  },
}));

const row = mapRawRowToCategory1(
  {
    product_name: "Sample Sweet",
    sku: "OAS-1",
    category: "Arabic Sweets",
    primary_uom: "kg",
    b2b_price: "120",
    gst_rate: "5",
    moq_value: "3",
    moq_uom: "kg",
  },
  1,
  "file",
);

beforeEach(() => {
  submit.mockClear();
  rules.clear();
});

describe("updating an existing product from the upload", () => {
  it("keeps the name, SKU, flags and anything the file leaves blank", () => {
    const payload = buildUpdatePayload({
      row,
      batchId: "b",
      fileName: "f",
      existingName: "Old name",
    });
    expect(payload.identity.product_name).toBe("Old name");
    expect(payload).not.toHaveProperty("sku_draft");
    expect(payload).not.toHaveProperty("flags");
    expect(payload).not.toHaveProperty("aliases");
    expect(payload.compliance.allergen_information).toBeNull();
    expect(payload.pricing.hsn).toBeNull();
  });

  it("proposes a new price and minimum order where none is live", async () => {
    expect(await submitRuleDrafts(row, "p1")).toBeNull();
    expect(submit.mock.calls.map(([c]) => [c.draftType, c.operation])).toEqual([
      ["pricing", "create"],
      ["moq", "create"],
    ]);
  });

  it("changes the live rule, and sends nothing when it already matches", async () => {
    rules.set("product_pricing_rules", [
      { id: "r1", calculated_price: 100, gst_rate: 5, uom: "kg" },
    ]);
    rules.set("product_moq_rules", [
      { id: "m1", moq_applicable: true, moq_value: 3, moq_uom: "kg" },
    ]);
    await submitRuleDrafts(row, "p1");
    expect(submit).toHaveBeenCalledTimes(1);
    expect(submit.mock.calls[0]?.[0]).toMatchObject({ operation: "update", targetRecordId: "r1" });
  });

  it("says which part could not be sent", async () => {
    submit.mockResolvedValueOnce({ ok: false, message: "not permitted" });
    expect(await submitRuleDrafts(row, "p1")).toBe("the price was not: not permitted");
  });
});
