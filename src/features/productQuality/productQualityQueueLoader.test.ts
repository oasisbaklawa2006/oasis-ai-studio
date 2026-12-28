import { beforeEach, describe, expect, it, vi } from "vitest";
import { loadProductQualityQueue } from "./productQualityQueueLoader";

const fetch = vi.hoisted(() => ({ products: vi.fn(), bundle: vi.fn() }));

vi.mock("@/features/productMaster/productListFetch", () => ({
  fetchProductsForMasterList: fetch.products,
  fetchProductAuthorityBundle: fetch.bundle,
}));

const emptyBundle = {
  mediaByProduct: {},
  pricingByProduct: {},
  moqByProduct: {},
  labelRows: [],
  hadErrors: false,
};

describe("loadProductQualityQueue", () => {
  beforeEach(() => {
    fetch.products.mockResolvedValue({
      products: [
        { id: "a", sku: "OAS-A", product_name: "No facts", is_active: true },
        {
          id: "b",
          sku: "OAS-B",
          product_name: "Has tax",
          is_active: true,
          hsn_code: "21069099",
          gst_rate: 5,
          grams_per_piece: 20,
        },
      ],
      error: null,
    });
    fetch.bundle.mockResolvedValue(emptyBundle);
  });

  it("lists active products and keeps their stored facts", async () => {
    const rows = await loadProductQualityQueue();
    const bare = rows.find((r) => r.productId === "a");
    expect(bare?.issues).toEqual(
      expect.arrayContaining(["missing_price", "missing_weight", "missing_gst_hsn"]),
    );
    const taxed = rows.find((r) => r.productId === "b");
    expect(taxed?.issues).not.toContain("missing_gst_hsn");
    expect(taxed?.issues).not.toContain("missing_weight");
    expect(taxed?.gstRate).toBe(5);
  });

  it("reports a failed read instead of calling everything missing", async () => {
    fetch.bundle.mockResolvedValue({ ...emptyBundle, hadErrors: true });
    await expect(loadProductQualityQueue()).rejects.toThrow("Could not read");
  });
});
