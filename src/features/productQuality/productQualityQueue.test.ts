import { describe, expect, it } from "vitest";
import type { ProductGovernanceRow } from "@/features/productGovernance/types";
import {
  buildProductQualityQueue,
  normalizeBulkQualityUpdate,
} from "@/features/productQuality/productQualityQueue";

const activeProduct = (id: string, sku: string, productName: string): ProductGovernanceRow =>
  ({ id, sku, product_name: productName, name: null, is_active: true }) as ProductGovernanceRow;

describe("productQualityQueue", () => {
  it("flags missing GST/HSN and duplicate names", () => {
    const rows = buildProductQualityQueue({
      products: [activeProduct("a", "OAS-A", "Misr Box"), activeProduct("b", "OAS-B", "Misr Box")],
      labelRows: [],
      bundlesByProduct: new Map([
        ["a", {}],
        ["b", {}],
      ]),
    });

    expect(rows.length).toBeGreaterThan(0);
    const dup = rows.find((r) => r.productId === "a");
    expect(dup?.issues).toContain("duplicate_name");
    expect(dup?.issues).toContain("missing_gst_hsn");
  });

  it("rejects bulk GST without operator value", () => {
    expect(normalizeBulkQualityUpdate({ productIds: ["x"], field: "gst_rate", value: "" }).ok).toBe(
      false,
    );
  });

  it("accepts operator-entered HSN for bulk apply", () => {
    const result = normalizeBulkQualityUpdate({
      productIds: ["x", "y"],
      field: "hsn_code",
      value: "19059090",
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.productIds).toEqual(["x", "y"]);
    }
  });
});
