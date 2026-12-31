import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildCategory1DraftPayload } from "./buildDraftPayload";
import { mapRawRowToCategory1 } from "./columnMapping";
import { detectExistingProductDuplicates } from "./duplicateDetection";
import { withCategoryTax } from "./menuTaxonomyRows";
import { parseCategory1File, parseCsvText } from "./parseFile";
import type { StagedCategory1Row } from "./types";
import { validateCategory1Row } from "./validate";

const db = vi.hoisted(() => ({ products: [] as unknown[], drafts: [] as unknown[], fail: false }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (table: string) => {
      const rows = () => (table === "products" ? db.products : db.drafts);
      const query = {
        select: () => query,
        eq: () => query,
        order: () => query,
        range: (from: number, to: number) =>
          Promise.resolve(
            db.fail
              ? { data: null, error: { message: "offline" } }
              : { data: rows().slice(from, to + 1), error: null },
          ),
      };
      return query;
    },
  },
}));

const stage = (raw: Record<string, string>, index = 1): StagedCategory1Row => {
  const row = mapRawRowToCategory1(raw, index, "menu.xlsx");
  const issues = validateCategory1Row(row);
  return {
    row,
    raw,
    columnMappings: [],
    issues,
    duplicates: [],
    canSubmit: !issues.some((issue) => issue.level === "error"),
  };
};
const codes = (row: StagedCategory1Row) => row.issues.map((issue) => issue.code);

beforeEach(() => {
  db.products = [];
  db.drafts = [];
  db.fail = false;
});

describe("reading the file", () => {
  it("keeps commas, quotes and line breaks inside a quoted cell", () => {
    const rows = parseCsvText('name,category,description\n"Baklawa, ""Mix""",Cookies,"one\ntwo"\n');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ name: 'Baklawa, "Mix"', description: "one\ntwo" });
  });

  it("refuses a file type it cannot read instead of showing nothing", async () => {
    await expect(parseCategory1File(new File(["x"], "menu.pdf"))).rejects.toThrow();
  });
});

describe("products that already exist", () => {
  it("recognises the same name in another pack size", async () => {
    db.products = [{ id: "p", sku: "OAS-1", name: "Cashew Finger", pack_size: "1 kg" }];
    const [row] = await detectExistingProductDuplicates([
      stage({ product: "cashew  finger", category: "Arabic Sweets", pack_size: "500 g" }),
    ]);
    expect(codes(row)).toContain("duplicate_existing_name");
    expect(row.canSubmit).toBe(true);
  });

  it("recognises one that is already waiting for approval", async () => {
    db.drafts = [{ name: "Cashew Finger" }];
    const [row] = await detectExistingProductDuplicates([
      stage({ product: "Cashew Finger", category: "Arabic Sweets" }),
    ]);
    expect(codes(row)).toContain("duplicate_waiting_draft");
  });

  it("looks past the first thousand products", async () => {
    db.products = Array.from({ length: 1500 }, (_, i) => ({
      id: `p${i}`,
      sku: `OAS-${i}`,
      name: `Item ${i}`,
      pack_size: null,
    }));
    const [row] = await detectExistingProductDuplicates([
      stage({ product: "Item 1400", category: "Arabic Sweets" }),
    ]);
    expect(codes(row)).toContain("duplicate_existing_name");
  });

  it("stops when the product list cannot be read, so nothing looks new by mistake", async () => {
    db.fail = true;
    await expect(
      detectExistingProductDuplicates([stage({ product: "X", category: "Arabic Sweets" })]),
    ).rejects.toThrow(/existing products/);
  });
});

describe("rows before sending", () => {
  it("refuses a category the menu does not have", () => {
    expect(stage({ product: "X", category: "Baklawas" }).canSubmit).toBe(false);
  });

  it("fills one HSN and GST for a whole category and leaves the others alone", () => {
    const rows = [
      stage({ product: "A", category: "Cookies" }, 1),
      stage({ product: "B", category: "Cookies", hsn_code: "19053100" }, 2),
      stage({ product: "C", category: "Dates" }, 3),
    ];
    const [a, b, c] = withCategoryTax(rows, "Cookies", "19059020", 5);
    expect(a.row).toMatchObject({ hsn_code: "19059020", gst_rate: 5 });
    expect(a.canSubmit).toBe(true);
    expect(b.row.hsn_code).toBe("19053100");
    expect(c).toBe(rows[2]);
  });

  it("sends no pack type when the file has none, so buyers never see 'NA'", () => {
    const { row } = stage({ product: "A", category: "Arabic Sweets" });
    const payload = buildCategory1DraftPayload({ row, batchId: "b", fileName: "f" });
    expect(payload.packing.primary_pack_type).toBeNull();
  });
});

describe("a row carrying an existing SKU", () => {
  it("is sent as an update of that product, not refused", async () => {
    db.products = [{ id: "p", sku: "OAS-1", name: "Cashew Finger", pack_size: null }];
    const [row] = await detectExistingProductDuplicates([
      stage({ product: "Finger Cashew", sku: "OAS-1", category: "Arabic Sweets" }),
    ]);
    expect(row.canSubmit).toBe(true);
    expect(row.duplicates).toMatchObject([
      { kind: "existing_sku", existingProductId: "p", existingName: "Cashew Finger" },
    ]);
  });
});

describe("an SKU that a retired product also has", () => {
  const product = (id: string, name: string, is_active: boolean) => ({
    id,
    sku: "OAS-9",
    name,
    pack_size: null,
    is_active,
  });
  const check = async () =>
    (
      await detectExistingProductDuplicates([
        stage({ product_name: "Sample", sku: "OAS-9", category: "Sweets", primary_uom: "kg" }),
      ])
    )[0];

  it("updates the product in use, whichever is listed last", async () => {
    db.products = [product("a", "In use", true), product("b", "Retired", false)];
    db.drafts = [];
    expect((await check()).duplicates.map((d) => d.existingProductId)).toEqual(["a"]);
  });

  it("is refused when two products in use share it", async () => {
    db.products = [product("a", "One", true), product("b", "Two", true)];
    db.drafts = [];
    const row = await check();
    expect(row.canSubmit).toBe(false);
    expect(row.duplicates).toEqual([]);
  });
});
