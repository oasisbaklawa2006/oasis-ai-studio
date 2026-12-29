import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ProductQualityQueueRow } from "./productQualityQueue";
import {
  priceError,
  renameProduct,
  submitPrice,
  weightError,
  writeTaxField,
  writeWeight,
} from "./qualityFixes";

const db = vi.hoisted(() => ({
  calls: [] as unknown[][],
  rules: [] as { id: string; price_channel: string }[],
  rpc: { draft_id: "d1", already_pending: false },
}));

vi.mock("@/integrations/supabase/client", () => {
  const record =
    (name: string) =>
    (...args: unknown[]) => {
      db.calls.push([name, ...args]);
      return chain;
    };
  const chain: Record<string, unknown> = Object.fromEntries(
    ["from", "update", "eq", "is", "or"].map((name) => [name, record(name)]),
  );
  // Writes end in select("id"); the rule lookup ends in select("id, price_channel").eq().
  chain.select = (columns: string) =>
    columns === "id"
      ? Promise.resolve({ data: [{ id: "p1" }], error: null })
      : { eq: async () => ({ data: db.rules, error: null }) };
  chain.rpc = async (...args: unknown[]) => {
    db.calls.push(["rpc", ...args]);
    return { data: [db.rpc], error: null };
  };
  return { supabase: chain };
});

const row = {
  productId: "p1",
  productName: "Midya",
  legacyName: "Midya",
  storedProductName: "Midya",
  pcsPerKg: null,
  gstRate: 5,
} as ProductQualityQueueRow;

const price = {
  channel: "b2b",
  amount: "2250",
  uom: "kg",
  gstRate: "",
  taxInclusive: false,
};

const payload = () => db.calls.find((c) => c[0] === "rpc")?.[2] as Record<string, unknown>;

beforeEach(() => {
  db.calls.length = 0;
  db.rules = [];
  db.rpc = { draft_id: "d1", already_pending: false };
});

describe("price", () => {
  it("is sent as a draft with what Core approval requires, never written live", async () => {
    expect(await submitPrice(row, price)).toEqual({ ok: true, alreadyPending: false });
    expect(payload().p_operation).toBe("create");
    expect(payload().p_payload).toMatchObject({
      scope: "product_pricing_rule",
      product_id: "p1",
      price_channel: "b2b",
      price_type: "fixed_price",
      base_price: 2250,
      calculated_price: 2250,
      uom: "kg",
      gst_rate: 5,
      tax_inclusive: false,
    });
    expect(db.calls.some((c) => c[0] === "update")).toBe(false);
  });

  it("updates the existing rule for the channel", async () => {
    db.rules = [{ id: "r9", price_channel: "b2b" }];
    await submitPrice(row, price);
    expect(payload()).toMatchObject({ p_operation: "update", p_target_record_id: "r9" });
  });

  it("says when a price is already waiting", async () => {
    db.rpc = { draft_id: "old", already_pending: true };
    expect(await submitPrice(row, price)).toEqual({ ok: true, alreadyPending: true });
  });

  it("refuses a missing unit, a zero price and B2B without GST", () => {
    expect(priceError(row, { ...price, uom: "" })).toBeTruthy();
    expect(priceError(row, { ...price, amount: "0" })).toBeTruthy();
    expect(priceError({ ...row, gstRate: null }, price)).toBeTruthy();
    expect(priceError({ ...row, gstRate: null }, { ...price, gstRate: "5" })).toBeNull();
  });
});

describe("weight and name", () => {
  it("fills only a blank piece weight, with pieces per kg beside it", async () => {
    expect(await writeWeight(row, "piece", "25")).toBeNull();
    expect(db.calls).toContainEqual(["update", { grams_per_piece: 25, pcs_per_kg: 40 }]);
    expect(db.calls).toContainEqual(["or", "grams_per_piece.is.null,grams_per_piece.lte.0"]);
  });

  it("refuses a piece weight that contradicts stored pieces per kg", async () => {
    expect(await writeWeight({ ...row, pcsPerKg: 100 }, "piece", "25")).toContain("contradict");
    expect(db.calls).toEqual([]);
  });

  it("fills a pack weight", async () => {
    await writeWeight(row, "pack", "500");
    expect(db.calls).toContainEqual(["update", { net_weight_g: 500 }]);
  });

  it("rejects a non-number and an empty name", async () => {
    expect(weightError("abc")).toBeTruthy();
    expect(await renameProduct(row, "  ")).toBeTruthy();
    expect(db.calls).toEqual([]);
  });

  it("renames only while the old name is still there", async () => {
    await renameProduct(row, " Midya Frozen ");
    expect(db.calls).toContainEqual([
      "update",
      { name: "Midya Frozen", product_name: "Midya Frozen" },
    ]);
    expect(db.calls).toContainEqual(["eq", "name", "Midya"]);
  });
});

// Someone else may fill or change a field after this queue was loaded.
describe("stale edits", () => {
  it("writes pieces per kg only while it still holds what was loaded", async () => {
    await writeWeight(row, "piece", "25");
    expect(db.calls).toContainEqual(["is", "pcs_per_kg", null]);
    db.calls.length = 0;
    await writeWeight({ ...row, pcsPerKg: 40 }, "piece", "25");
    expect(db.calls).toContainEqual(["eq", "pcs_per_kg", 40]);
  });

  it("does not add a weight beside one saved in another weight column", async () => {
    await writeWeight(row, "piece", "25");
    expect(db.calls).toContainEqual([
      "or",
      "weight_per_pc_grams.is.null,weight_per_pc_grams.lte.0",
    ]);
    await writeWeight(row, "pack", "500");
    expect(db.calls).toContainEqual(["or", "net_weight_grams.is.null,net_weight_grams.lte.0"]);
  });

  it("renames only while both stored names are unchanged", async () => {
    await renameProduct(row, "Midya Frozen");
    expect(db.calls).toContainEqual(["eq", "product_name", "Midya"]);
    db.calls.length = 0;
    await renameProduct({ ...row, storedProductName: null }, "Midya Frozen");
    expect(db.calls).toContainEqual(["is", "product_name", null]);
  });

  it("does not fill a blank GST over a percentage saved meanwhile", async () => {
    const storedGst = { rate: null, percentage: null };
    await writeTaxField("gst_rate", { productId: "p1", from: null, to: "5", storedGst });
    expect(db.calls).toContainEqual(["is", "gst_percentage", null]);
  });

  it("overwrites GST only while both rate columns still hold what was loaded", async () => {
    const change = { productId: "p1", from: 18, to: "5" };
    await writeTaxField("gst_rate", { ...change, storedGst: { rate: 18, percentage: 12 } });
    expect(db.calls).toContainEqual(["eq", "gst_rate", 18]);
    expect(db.calls).toContainEqual(["eq", "gst_percentage", 12]);
    db.calls.length = 0;
    // An older row holds the rate only in gst_percentage.
    await writeTaxField("gst_rate", { ...change, storedGst: { rate: null, percentage: 18 } });
    expect(db.calls).toContainEqual(["is", "gst_rate", null]);
    expect(db.calls).toContainEqual(["eq", "gst_percentage", 18]);
  });
});
