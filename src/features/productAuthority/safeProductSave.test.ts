import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  changedColumns,
  changedPriceForm,
  movedColumns,
  priceEntryError,
  skuSaveBlockReason,
  staleSaveMessage,
  updateProductSafely,
} from "./safeProductSave";

const db = vi.hoisted(() => ({
  live: {} as Record<string, unknown>,
  matched: true,
  writes: [] as Array<{ patch: unknown; filters: unknown[][] }>,
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => ({
      select: () => ({
        eq: () => ({ single: () => Promise.resolve({ data: db.live, error: null }) }),
      }),
      update: (patch: unknown) => {
        const write = { patch, filters: [] as unknown[][] };
        db.writes.push(write);
        const query = {
          eq: (...args: unknown[]) => {
            write.filters.push(["eq", ...args]);
            return query;
          },
          is: (...args: unknown[]) => {
            write.filters.push(["is", ...args]);
            return query;
          },
          select: () =>
            Promise.resolve({ data: db.matched ? [{ ...db.live, saved: true }] : [], error: null }),
        };
        return query;
      },
    }),
  },
}));

describe("updateProductSafely", () => {
  const loaded = { id: "p1", short_name: "Old", description: null };

  beforeEach(() => {
    db.live = { ...loaded };
    db.matched = true;
    db.writes = [];
  });

  it("refuses a stale save and writes nothing", async () => {
    db.live = { ...loaded, short_name: "Newer" };
    const result = await updateProductSafely("p1", { short_name: "Old", description: "x" }, loaded);
    expect(result.error).toMatch(/Someone changed short name/);
    expect(db.writes).toEqual([]);
  });

  it("writes only what changed, only while the old value still stands", async () => {
    const result = await updateProductSafely("p1", { short_name: "Old", description: "x" }, loaded);
    expect(result.error).toBeNull();
    expect(db.writes).toEqual([
      {
        patch: { description: "x" },
        filters: [
          ["eq", "id", "p1"],
          ["is", "description", null],
        ],
      },
    ]);
  });

  it("writes nothing when nothing changed", async () => {
    const result = await updateProductSafely("p1", { short_name: "Old" }, loaded);
    expect(result).toEqual({ data: db.live, error: null });
    expect(db.writes).toEqual([]);
  });

  it("reports a save that matched no row instead of claiming success", async () => {
    db.matched = false;
    const result = await updateProductSafely("p1", { description: "x" }, loaded);
    expect(result.data).toBeNull();
    expect(result.error).toMatch(/Not saved/);
  });
});

describe("movedColumns", () => {
  const loaded = { short_name: "Old", description: "d", net_weight_g: 500, tags: ["a"] };

  it("names a field someone else changed after the product was opened", () => {
    const row = { short_name: "Old", description: "mine" };
    expect(movedColumns(row, loaded, { ...loaded, short_name: "Newer" })).toEqual(["short_name"]);
  });

  it("treats blank and null, and number and numeric text, as the same value", () => {
    const row = { description: "", net_weight_g: "500" };
    const live = { ...loaded, description: null };
    expect(movedColumns(row, { ...loaded, description: "" }, live)).toEqual([]);
  });

  it("ignores columns owned by the media and variant editors", () => {
    const row = { hero_image_url: null, image_url: null, variant_key: null };
    const live = { hero_image_url: "x", image_url: "y", variant_key: "z" };
    expect(movedColumns(row, {}, live)).toEqual([]);
  });
});

describe("changedColumns", () => {
  it("keeps only what differs from the product as opened", () => {
    const loaded = { short_name: "Old", net_weight_g: 500, extra: { b: 1, a: 2 }, mrp: null };
    const row = { short_name: "New", net_weight_g: "500", extra: { a: 2, b: 1 }, mrp: "" };
    expect(changedColumns(row, loaded)).toEqual({ short_name: "New" });
  });
});

describe("changedPriceForm", () => {
  const loaded = { b2b_price: 0, mrp: 245, wholesale_price: 170, primary_uom: "kg" };

  it("sends no price when the person only edited something else", () => {
    const form = { ...loaded, short_name: "New" };
    expect(changedPriceForm(form, loaded)).toEqual({ primary_uom: "kg" });
  });

  it("sends only the price the person changed", () => {
    const form = { ...loaded, mrp: "260" };
    expect(changedPriceForm(form, loaded)).toEqual({ primary_uom: "kg", mrp: "260" });
  });

  it("sends a price again when what it is per changes", () => {
    const form = { ...loaded, retail_uom: "pack" };
    expect(changedPriceForm(form, loaded)).toEqual({
      primary_uom: "kg",
      retail_uom: "pack",
      mrp: 245,
    });
  });

  it("never sends a zero price, also for a new product", () => {
    expect(changedPriceForm({ b2b_price: 0, mrp: "300" }, null)).toEqual({ mrp: "300" });
  });

  it("asks the person to fix a price they set to zero", () => {
    expect(priceEntryError({ ...loaded, mrp: "0" }, loaded)).toMatch(/above zero/);
    expect(priceEntryError(loaded, loaded)).toBeNull();
  });
});

describe("skuSaveBlockReason", () => {
  it("lets an existing product keep its short code", () => {
    expect(skuSaveBlockReason("OAS-ALM-500", "OAS-ALM-500")).toBeNull();
  });

  it("still refuses a new or changed short code", () => {
    expect(skuSaveBlockReason("OAS-ALM-500", null)).toMatch(/not a structured/);
    expect(skuSaveBlockReason("OAS-ALM-501", "OAS-ALM-500")).toMatch(/not a structured/);
  });

  it("still refuses placeholder and blank codes", () => {
    expect(skuSaveBlockReason("DRAFT-1", "DRAFT-1")).toMatch(/placeholder/);
    expect(skuSaveBlockReason("", "")).toMatch(/required/);
  });
});

describe("staleSaveMessage", () => {
  it("says what moved and what to do", () => {
    expect(staleSaveMessage(["short_name"])).toBe(
      "Not saved. Someone changed short name after you opened this product. Copy your edits, then reload the page.",
    );
  });
});
