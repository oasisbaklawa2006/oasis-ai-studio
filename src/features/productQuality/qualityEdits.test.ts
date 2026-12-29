import { beforeEach, describe, expect, it, vi } from "vitest";
import { changeHsn, changeWeight, proposeMoq, proposePrice } from "./qualityEdits";
import { QUEUE_NOT_SAVED_MESSAGE } from "./qualityFixes";

const db = vi.hoisted(() => ({
  calls: [] as unknown[][],
  touched: [{ id: "p1" }] as { id: string }[],
  rules: [] as Record<string, unknown>[],
  drafts: [] as { payload: Record<string, unknown> }[],
  submitDraft: vi.fn(),
}));

vi.mock("@/features/catalogueDrafts/draftService", () => ({
  submitCatalogueDraft: db.submitDraft,
}));

vi.mock("@/integrations/supabase/client", () => {
  const from = (table: string) => {
    let writing = false;
    const record =
      (name: string) =>
      (...args: unknown[]) => {
        if (name === "update") writing = true;
        db.calls.push([name, ...args]);
        return chain;
      };
    const chain: Record<string, unknown> = Object.fromEntries(
      ["update", "eq", "is"].map((name) => [name, record(name)]),
    );
    chain.select = () => {
      if (writing) return Promise.resolve({ data: db.touched, error: null });
      const data = table === "catalogue_moq_drafts" ? db.drafts : db.rules;
      return { eq: async () => ({ data, error: null }) };
    };
    return chain;
  };
  return {
    supabase: {
      from,
      rpc: async (...args: unknown[]) => {
        db.calls.push(["rpc", ...args]);
        return { data: [{ draft_id: "d1", already_pending: false }], error: null };
      },
    },
  };
});

const patch = () => db.calls.find((c) => c[0] === "update")?.[1];

beforeEach(() => {
  db.calls.length = 0;
  db.touched = [{ id: "p1" }];
  db.rules = [];
  db.drafts = [];
  db.submitDraft.mockReset().mockResolvedValue({ ok: true, message: "" });
});

describe("changing a weight", () => {
  const loaded = { grams_per_piece: 25, weight_per_pc_grams: null, pcs_per_kg: 40 };

  it("replaces the piece weight and pieces per kg, only while both are unchanged", async () => {
    expect(await changeWeight("p1", loaded, "piece", "20")).toBeNull();
    expect(patch()).toEqual({ grams_per_piece: 20, pcs_per_kg: 50 });
    expect(db.calls).toContainEqual(["eq", "grams_per_piece", 25]);
    expect(db.calls).toContainEqual(["eq", "pcs_per_kg", 40]);
    expect(db.calls).toContainEqual(["is", "weight_per_pc_grams", null]);
  });

  it("keeps the older net weight column in step", async () => {
    await changeWeight("p1", { net_weight_g: null, net_weight_grams: 500 }, "net", "450");
    expect(patch()).toEqual({ net_weight_g: 450, net_weight_grams: 450 });
    expect(db.calls).toContainEqual(["eq", "net_weight_grams", 500]);
  });

  it("marks a typed carton weight as overriding the calculated one", async () => {
    await changeWeight("p1", { gross_carton_weight_kg: 11 }, "carton", "12.5");
    expect(patch()).toEqual({
      gross_carton_weight_kg: 12.5,
      gross_carton_weight_overridden: true,
    });
  });

  it("says the change was not saved when the stored value moved", async () => {
    db.touched = [];
    expect(await changeWeight("p1", loaded, "piece", "20")).toBe(QUEUE_NOT_SAVED_MESSAGE);
    expect(await changeHsn("p1", { hsn_code: "19059090" }, "21069099")).toBe(
      QUEUE_NOT_SAVED_MESSAGE,
    );
  });
});

describe("changing a price", () => {
  const rule = { id: "r1", price_channel: "b2b", calculated_price: 750, updated_at: "t1" };
  const input = { channel: "b2b", amount: "800", uom: "box", gstRate: "5", taxInclusive: false };

  it("proposes an update to the shown rule", async () => {
    db.rules = [rule];
    expect(await proposePrice("p1", rule, input)).toBeNull();
    expect(db.calls.find((c) => c[0] === "rpc")?.[2]).toMatchObject({
      p_operation: "update",
      p_target_record_id: "r1",
      p_payload: { calculated_price: 800, uom: "box", gst_rate: 5 },
    });
    expect(patch()).toBeUndefined();
  });

  it("sends nothing when the rule changed after it was shown", async () => {
    db.rules = [{ ...rule, updated_at: "t2" }];
    expect(await proposePrice("p1", rule, input)).toContain("changed after you opened it");
    db.rules = [rule];
    expect(await proposePrice("p1", null, input)).toContain("changed after you opened it");
    expect(db.calls.some((c) => c[0] === "rpc")).toBe(false);
  });
});

describe("changing a MOQ", () => {
  const rule = { id: "m1", channel: "b2b", moq_value: 3, updated_at: "t1" };
  const input = { channel: "b2b", quantity: "10", uom: "kg", step: "", cartonQty: "20" };

  it("proposes it for approval and leaves a blank step as it is", async () => {
    db.rules = [rule];
    expect(await proposeMoq("p1", rule, input)).toBeNull();
    const draft = db.submitDraft.mock.calls[0][0];
    expect(draft).toMatchObject({
      draftType: "moq",
      operation: "update",
      targetRecordId: "m1",
      payload: { product_id: "p1", channel: "b2b", moq_value: 10, min_carton_qty: 20 },
    });
    expect(draft.payload).not.toHaveProperty("increment_value");
    expect(patch()).toBeUndefined();
  });

  it("does not stack a second waiting MOQ", async () => {
    db.rules = [rule];
    db.drafts = [{ payload: { product_id: "p1", channel: "b2b" } }];
    expect(await proposeMoq("p1", rule, input)).toContain("already waiting");
    expect(db.submitDraft).not.toHaveBeenCalled();
  });
});
