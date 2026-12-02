import { describe, expect, it } from "vitest";
import { CENTRAL_COMPAT_PRODUCT_COLUMNS } from "./liveProductsSchema";
import { stripUnknownProductFields } from "./productSchemaAdapter";

describe("CENTRAL_COMPAT_PRODUCT_COLUMNS pallet authority", () => {
  const palletColumns = ["cartons_per_pallet", "master_cartons_per_pallet", "pallet_uom"] as const;

  it("lists the three Core Point33 pallet columns as writable", () => {
    for (const column of palletColumns) {
      expect(CENTRAL_COMPAT_PRODUCT_COLUMNS).toContain(column);
    }
  });

  it("passes pallet columns through the live-products sanitiser", () => {
    const { payload, stripped } = stripUnknownProductFields({
      cartons_per_pallet: 12,
      master_cartons_per_pallet: 3,
      pallet_uom: "Verified type",
    });
    expect(payload).toEqual({
      cartons_per_pallet: 12,
      master_cartons_per_pallet: 3,
      pallet_uom: "Verified type",
    });
    expect(stripped).toEqual([]);
  });

  it("rejects an unlisted column", () => {
    expect(CENTRAL_COMPAT_PRODUCT_COLUMNS).not.toContain("pallet_weight_kg");
    const { payload, stripped } = stripUnknownProductFields({
      pallet_uom: "Verified type",
      pallet_weight_kg: 500,
    });
    expect(payload).not.toHaveProperty("pallet_weight_kg");
    expect(stripped).toContain("pallet_weight_kg");
  });
});
