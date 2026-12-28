import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ProductQualityQueueRow } from "./productQualityQueue";
import { priceError, renameProduct, submitPrice, weightError, writeWeight } from "./qualityFixes";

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
    ["from", "update", "eq", "or"].map((name) => [name, record(name)]),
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
