import { detectProductMasterDuplicates } from "@/features/productGovernance/duplicateDetection";
import type {
  ProductDuplicateSignal,
  ProductGovernanceRow,
  ProductLabelBarcodeRow,
} from "@/features/productGovernance/types";
import {
  buildProductReadinessSnapshot,
  type ProductAuthorityBundle,
} from "@/features/readiness/productReadinessSnapshot";

export type ProductQualityIssue =
  | "missing_price"
  | "missing_weight"
  | "missing_gst_hsn"
  | "missing_photo"
  | "missing_description"
  | "duplicate_name";

/** The two GST columns as stored; `gstRate` shows the first that is set. */
export type StoredGst = { rate: number | null; percentage: number | null };

export type ProductQualityQueueRow = {
  productId: string;
  sku: string;
  productName: string;
  isActive: boolean;
  hsnCode: string | null;
  gstRate: number | null;
  storedGst: StoredGst;
  /** `products.name`, which a rename is guarded on. */
  legacyName: string | null;
  /** `products.product_name` as stored; a rename is guarded on it too. */
  storedProductName: string | null;
  pcsPerKg: number | null;
  heroUrl: string | null;
  /** Unit columns, used to prefill the selling unit of a new price. */
  unitFields: Record<string, unknown>;
  /** The product and its price and MOQ rules as loaded, for editing existing values. */
  stored: Record<string, unknown>;
  priceRules: Record<string, unknown>[];
  moqRules: Record<string, unknown>[];
  issues: ProductQualityIssue[];
  duplicateSignals: ProductDuplicateSignal[];
  editPath: string;
  complianceTabPath: string;
  mediaPath: string;
};

const record = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;

const text = (value: unknown): string | null =>
  typeof value === "string" && value.trim() ? value.trim() : null;

const num = (value: unknown): number | null => {
  if (value === null || value === undefined || value === "") return null;
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};

function hasWeightEvidence(row: Record<string, unknown>): boolean {
  const fields = [
    row.grams_per_piece,
    row.weight_per_pc_grams,
    row.weight_per_box_kg,
    row.net_weight_g,
    row.net_weight_grams,
  ];
  return fields.some((f) => {
    const n = num(f);
    return n !== null && n > 0;
  });
}

function hasGstHsn(row: Record<string, unknown>): boolean {
  const hsn = text(row.hsn_code);
  const gst = row.gst_rate ?? row.gst_percentage;
  return !!(hsn && gst !== null && gst !== undefined && String(gst).trim() !== "");
}

function duplicateNameIssues(signals: ProductDuplicateSignal[]): ProductQualityIssue[] {
  if (signals.some((s) => s.kind === "same_name" || s.kind === "similar_name")) {
    return ["duplicate_name"];
  }
  return [];
}

export function buildProductQualityQueue(args: {
  products: ProductGovernanceRow[];
  labelRows: ProductLabelBarcodeRow[];
  bundlesByProduct: Map<string, Partial<ProductAuthorityBundle>>;
  /** Also list products with nothing to fix, so their values can still be edited. */
  includeClean?: boolean;
}): ProductQualityQueueRow[] {
  const duplicateMap = detectProductMasterDuplicates(args.products, args.labelRows);
  const out: ProductQualityQueueRow[] = [];

  for (const product of args.products) {
    const id = product.id;
    const row = record(product) ?? {};
    const sku = text(product.sku) ?? "—";
    const productName = text(product.product_name ?? product.name) ?? "Unnamed product";
    const isActive = row.is_active === true;
    if (!isActive) continue;

    const bundle = args.bundlesByProduct.get(id) ?? {};
    const snapshot = buildProductReadinessSnapshot(row, bundle);
    const issues: ProductQualityIssue[] = [];

    if (!snapshot.readiness.dimensions.find((d) => d.dimension === "pricing_status")?.complete) {
      issues.push("missing_price");
    }
    if (!hasWeightEvidence(row)) {
      issues.push("missing_weight");
    }
    if (!hasGstHsn(row)) {
      issues.push("missing_gst_hsn");
    }
    if (!snapshot.readiness.dimensions.find((d) => d.dimension === "media_status")?.complete) {
      issues.push("missing_photo");
    }

    if (!text(row.description)) {
      issues.push("missing_description");
    }

    const duplicateSignals = duplicateMap.get(id) ?? [];
    issues.push(...duplicateNameIssues(duplicateSignals));

    if (issues.length === 0 && !args.includeClean) continue;

    out.push({
      productId: id,
      sku,
      productName,
      isActive,
      hsnCode: text(row.hsn_code),
      gstRate: num(row.gst_rate ?? row.gst_percentage),
      storedGst: { rate: num(row.gst_rate), percentage: num(row.gst_percentage) },
      legacyName: typeof row.name === "string" ? row.name : null,
      storedProductName: typeof row.product_name === "string" ? row.product_name : null,
      pcsPerKg: num(row.pcs_per_kg),
      heroUrl: text(row.hero_image_url ?? row.image_url),
      unitFields: {
        primary_uom: row.primary_uom,
        retail_uom: row.retail_uom,
        b2b_uom: row.b2b_uom,
        retail_price_basis: row.retail_price_basis,
        b2b_price_basis: row.b2b_price_basis,
      },
      stored: row,
      priceRules: (bundle.pricingRows ?? []).map((r) => record(r) ?? {}),
      moqRules: (bundle.moqRows ?? []).map((r) => record(r) ?? {}),
      issues: [...new Set(issues)],
      duplicateSignals,
      editPath: `/products/${id}`,
      complianceTabPath: `/products/${id}?tab=compliance`,
      mediaPath: `/products/${id}/media`,
    });
  }

  return out.sort((a, b) => a.productName.localeCompare(b.productName));
}

export type BulkQualityField = "hsn_code" | "gst_rate";

export type BulkQualityUpdatePayload = {
  productIds: string[];
  field: BulkQualityField;
  value: string;
};

/** Values are operator-supplied only — never invented defaults. */
export function normalizeBulkQualityUpdate(
  payload: BulkQualityUpdatePayload,
):
  | { ok: true; field: BulkQualityField; value: string; productIds: string[] }
  | { ok: false; error: string } {
  const ids = [...new Set(payload.productIds.filter((id) => id.trim()))];
  if (ids.length === 0) return { ok: false, error: "Select at least one product." };
  const raw = payload.value.trim();
  if (!raw) return { ok: false, error: "Enter a value — the system will not guess HSN or GST." };
  if (payload.field === "gst_rate") {
    const parsed = Number(raw);
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > 100) {
      return { ok: false, error: "GST must be a number between 0 and 100." };
    }
    return { ok: true, field: payload.field, value: String(parsed), productIds: ids };
  }
  if (!/^\d{4,8}$/.test(raw)) {
    return { ok: false, error: "HSN should be 4–8 digits." };
  }
  return { ok: true, field: payload.field, value: raw, productIds: ids };
}

export type BulkQualityChange = {
  productId: string;
  productName: string;
  from: string | number | null;
  to: string;
  storedGst: StoredGst;
};

/** What a bulk apply would do. Products that already have a value are left alone unless asked. */
export function planBulkQualityUpdate(
  rows: ProductQualityQueueRow[],
  update: { productIds: string[]; field: BulkQualityField; value: string },
  overwrite: boolean,
): { changes: BulkQualityChange[]; kept: BulkQualityChange[] } {
  const changes: BulkQualityChange[] = [];
  const kept: BulkQualityChange[] = [];
  const ids = new Set(update.productIds);
  for (const row of rows) {
    if (!ids.has(row.productId)) continue;
    const from = update.field === "gst_rate" ? row.gstRate : row.hsnCode;
    if (from !== null && String(from) === update.value) continue;
    const change = {
      productId: row.productId,
      productName: row.productName,
      from,
      to: update.value,
      storedGst: row.storedGst,
    };
    if (from === null || overwrite) changes.push(change);
    else kept.push(change);
  }
  return { changes, kept };
}
