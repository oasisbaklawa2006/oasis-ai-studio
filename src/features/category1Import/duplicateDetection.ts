import type { SupabaseClient } from "@supabase/supabase-js";
import {
  normalizeNamePackKey,
  normalizeProductName,
  normalizeProductSku,
  productCollisionLabel,
} from "@/features/productGovernance/productDuplicateContract";
import { supabase } from "@/integrations/supabase/client";
import type { DuplicateMatch, StagedCategory1Row } from "./types";

export function detectInFileDuplicates(staged: StagedCategory1Row[]): {
  rowIndex: number;
  duplicates: DuplicateMatch[];
}[] {
  const skuMap = new Map<string, number>();
  const namePackMap = new Map<string, number>();
  const results: { rowIndex: number; duplicates: DuplicateMatch[] }[] = [];

  for (const entry of staged) {
    const dupes: DuplicateMatch[] = [];
    const sku = normalizeProductSku(entry.row.sku);
    if (sku) {
      const first = skuMap.get(sku);
      if (first != null) {
        dupes.push({
          kind: "in_file_sku",
          matchedValue: entry.row.sku ?? sku ?? "",
          matchedRowIndex: first,
        });
      } else {
        skuMap.set(sku, entry.row.rowIndex);
      }
    }

    const np = normalizeNamePackKey(entry.row.product_name, entry.row.pack_size);
    if (np) {
      const first = namePackMap.get(np);
      if (first != null) {
        dupes.push({
          kind: "in_file_name_pack",
          matchedValue: `${entry.row.product_name} / ${entry.row.pack_size ?? "—"}`,
          matchedRowIndex: first,
        });
      } else {
        namePackMap.set(np, entry.row.rowIndex);
      }
    }

    if (dupes.length) {
      results.push({ rowIndex: entry.row.rowIndex, duplicates: dupes });
    }
  }

  return results;
}

const PAGE = 1000;

type ExistingProduct = {
  id: string;
  sku: string | null;
  name: string | null;
  pack_size: string | null;
  is_active: boolean | null;
};
type Page<T> = PromiseLike<{ data: T[] | null; error: { message: string } | null }>;

async function readAll<T>(page: (from: number, to: number) => Page<T>): Promise<T[]> {
  const rows: T[] = [];
  try {
    for (;;) {
      const answer = await page(rows.length, rows.length + PAGE - 1);
      if (answer.error) throw new Error(answer.error.message);
      const found = answer.data ?? [];
      rows.push(...found);
      if (found.length < PAGE) return rows;
    }
  } catch (error) {
    // Without a complete list an existing product would look new, so stop here.
    const reason = error instanceof Error ? error.message : "no answer";
    throw new Error(`Could not check for existing products: ${reason}`, { cause: error });
  }
}

/**
 * Compares the rows with the product list and with drafts still waiting for approval. Read only.
 * A row carrying an existing SKU updates that product. The same name without a SKU only warns, since it can
 * be a new pack size; the page leaves such rows unticked.
 */
export async function detectExistingProductDuplicates(
  staged: StagedCategory1Row[],
): Promise<StagedCategory1Row[]> {
  const [products, drafts] = await Promise.all([
    readAll<ExistingProduct>((from, to) =>
      supabase
        .from("products")
        .select("id, sku, name, pack_size, is_active")
        .order("id")
        .range(from, to),
    ),
    readAll<{ name: string | null; operation: string; target_record_id: string | null }>(
      (from, to) =>
        // The generated types do not list the draft tables.
        (supabase as unknown as SupabaseClient)
          .from("catalogue_product_drafts")
          .select("name:payload->identity->>product_name, operation, target_record_id")
          .eq("status", "pending_approval")
          .order("id")
          .range(from, to),
    ),
  ]);

  // Retired products often keep an SKU that a live product also has, so a live one wins.
  const skuIndex = new Map<string, ExistingProduct>();
  const sharedByLive = new Set<string>();
  const nameIndex = new Map<string, ExistingProduct>();
  for (const product of products) {
    const sku = normalizeProductSku(product.sku);
    if (sku) {
      const held = skuIndex.get(sku);
      if (held && held.is_active !== false && product.is_active !== false) sharedByLive.add(sku);
      if (!held || held.is_active === false) skuIndex.set(sku, product);
    }
    const name = normalizeProductName(product.name);
    if (name && !nameIndex.has(name)) nameIndex.set(name, product);
  }
  const waiting = new Set(
    drafts.filter((d) => d.operation !== "update").map((d) => normalizeProductName(d.name)),
  );
  const changing = new Set(
    drafts.filter((d) => d.operation === "update").map((d) => d.target_record_id),
  );

  return staged.map((entry) => {
    const duplicates = [...entry.duplicates];
    const issues = [...entry.issues];

    const sku = normalizeProductSku(entry.row.sku);
    const name = normalizeProductName(entry.row.product_name);
    const bySku = sku ? skuIndex.get(sku) : undefined;
    const byName = name ? nameIndex.get(name) : undefined;
    if (sku && sharedByLive.has(sku)) {
      issues.push({
        level: "error",
        code: "duplicate_existing_sku",
        message: `More than one product in use has the SKU ${entry.row.sku}. Fix the SKU first.`,
      });
    } else if (bySku) {
      const label = productCollisionLabel(bySku);
      duplicates.push({
        kind: "existing_sku",
        matchedValue: entry.row.sku ?? "",
        existingProductId: bySku.id,
        existingLabel: label,
        existingName: bySku.name ?? undefined,
      });
      issues.push({
        level: "warning",
        code: "duplicate_existing_sku",
        message: `Updates the product you already have: ${label}`,
      });
    } else if (byName) {
      const label = productCollisionLabel(byName);
      duplicates.push({
        kind: "existing_name",
        matchedValue: entry.row.product_name,
        existingProductId: byName.id,
        existingLabel: label,
      });
      issues.push({
        level: "warning",
        code: "duplicate_existing_name",
        message: `Already in the product list: ${label}${byName.pack_size ? `, ${byName.pack_size}` : ""}`,
      });
    }
    if (bySku ? changing.has(bySku.id) : name && waiting.has(name)) {
      duplicates.push({ kind: "waiting_draft", matchedValue: entry.row.product_name });
      issues.push({
        level: "warning",
        code: "duplicate_waiting_draft",
        message: "Already sent and waiting for approval",
      });
    }

    return {
      ...entry,
      duplicates,
      issues,
      canSubmit: !issues.some((i) => i.level === "error"),
    };
  });
}
