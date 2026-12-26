import { describe, expect, it } from "vitest";
import {
  type BuyerChecklistInput,
  buildBuyerChecklist,
  buyerPriceRule,
  indiaToday,
} from "./buyerChecklist";

const today = "2026-12-26";
const product = {
  id: "p1",
  sku: "OAS-AS-BKL-ASS-LOOSE-0001",
  product_name: "Cashew Finger",
  category: "Baklawa",
  is_active: true,
  usage_scope: "sellable",
  is_catalogue_ready: false,
  visible_in_catalog: false,
  hero_image_url: "https://cdn.example/a.jpg",
  packaging_code: "LOOSE",
  product_class: "bulk_loose_product",
  main_department: "ready_goods_store",
  production_department: "arabic_sweets",
  primary_uom: "kg",
  b2b_uom: "kg",
  uom: "kg",
  description: "Crisp filo with cashew",
  short_description: "Crisp filo with cashew",
  net_weight_g: 1000,
  pack_size: "1 kg",
  pieces_per_kg: 50,
  qty_per_pack: 1,
};
const price = {
  id: "r1",
  product_id: "p1",
  price_channel: "b2b",
  approval_status: "approved",
  base_price: 100,
  gst_rate: 5,
};
const minimum = {
  product_id: "p1",
  channel: "b2b",
  moq_applicable: true,
  moq_value: 3,
  moq_uom: "kg",
};
const photo = {
  id: "m1",
  type: "hero_image",
  file_url: product.hero_image_url,
  status: "approved",
};

const check = (change: Record<string, unknown> = {}, parts: Partial<BuyerChecklistInput> = {}) =>
  buildBuyerChecklist({
    products: [{ ...product, ...change }],
    pricingByProduct: { p1: [price] },
    moqByProduct: { p1: [minimum] },
    mediaByProduct: { p1: [photo] } as unknown as BuyerChecklistInput["mediaByProduct"],
    packagingAuthority: { activeCodes: new Set(["LOOSE"]) },
    today,
    ...parts,
  })[0];
const labels = (item: ReturnType<typeof check>) => item.needs.map((need) => need.label);

describe("buyer checklist", () => {
  it("marks a complete product as ready to show", () => {
    expect(labels(check())).toEqual([]);
    expect(check().status).toBe("ready");
  });

  it("names a missing photo, price and minimum in plain words, once each", () => {
    const item = check(
      { hero_image_url: null },
      { pricingByProduct: {}, moqByProduct: {}, mediaByProduct: {} },
    );
    expect(item.status).toBe("missing");
    expect(labels(item)).toEqual(
      expect.arrayContaining(["Photo", "Approved buyer price", "Minimum order"]),
    );
    expect(new Set(labels(item)).size).toBe(item.needs.length);
  });

  it("names the product details that are missing instead of showing a score", () => {
    const item = check(
      { production_department: null, hero_image_url: null },
      { mediaByProduct: {} },
    );
    expect(labels(item)).toEqual(
      expect.arrayContaining(["Factory department", "HSN and GST check"]),
    );
    expect(labels(item).join(" ")).not.toMatch(/Truth|threshold/);
  });

  it("says when a price only waits for approval", () => {
    const item = check(
      {},
      { pricingByProduct: { p1: [{ ...price, approval_status: "pending_approval" }] } },
    );
    expect(labels(item)).toContain("Buyer price is waiting for approval");
  });

  it("does not count the old list price as a buyer price", () => {
    expect(labels(check({ price_b2b: 100 }, { pricingByProduct: {} }))).toContain(
      "Approved buyer price",
    );
  });

  it("flags a shown product that buyers cannot order because GST is missing", () => {
    const item = check(
      { is_catalogue_ready: true, visible_in_catalog: true },
      { pricingByProduct: { p1: [{ ...price, gst_rate: null }] } },
    );
    expect(item.status).toBe("live_problem");
    expect(labels(item)).toEqual(["GST rate on the buyer price"]);
  });

  it("accepts a GST rate of zero", () => {
    expect(check({}, { pricingByProduct: { p1: [{ ...price, gst_rate: 0 }] } }).status).toBe(
      "ready",
    );
  });

  it("keeps a finished product that was taken off apart from the ready ones", () => {
    expect(check({ is_catalogue_ready: true, visible_in_catalog: false }).status).toBe("hidden");
  });

  it("leaves out archived and internal products", () => {
    expect(check({ is_active: false })).toBeUndefined();
    expect(check({ usage_scope: "internal_only" })).toBeUndefined();
  });

  it("uses the same price rule as Core: valid today, newest start date first", () => {
    const rows = [
      { ...price, id: "old", valid_from: "2026-01-01" },
      { ...price, id: "new", valid_from: "2026-12-01" },
      { ...price, id: "undated" },
      { ...price, id: "future", valid_from: "2027-01-01" },
      { ...price, id: "ended", valid_from: "2026-12-20", valid_until: "2026-12-25" },
    ];
    expect(buyerPriceRule(rows, today)?.id).toBe("new");
  });

  it("uses the Indian date", () => {
    expect(indiaToday(new Date("2026-12-25T20:00:00Z"))).toBe("2026-12-26");
  });
});
