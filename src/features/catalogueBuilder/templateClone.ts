import type { CatalogueCollectionItemRow, CatalogueCollectionRow } from "./types";

export type CloneDecision =
  | { ok: true; title: string; items: CloneItemPlan[] }
  | { ok: false; reason: CloneBlockReason; message: string };

export type CloneBlockReason =
  | "template_not_approved"
  | "template_empty"
  | "asset_protection_lock_unconfirmed";

export type CloneItemPlan = {
  product_id: string;
  sort_order: number;
  is_featured: boolean;
};

/** Statuses a collection must hold before it can seed a clone. Everything else fails closed. */
const APPROVED_TEMPLATE_STATUSES: ReadonlySet<CatalogueCollectionRow["status"]> = new Set([
  "published",
]);

/**
 * Plan a draft clone of an approved collection. Pure: it decides, the caller writes.
 *
 * The clone is always a new *draft*. It carries product membership and order only —
 * never a share link, a published status, a print snapshot, or display/price overrides —
 * so promotion, print validation and the Asset Protection Lock all re-apply to the copy.
 */
export function planTemplateClone(
  template: Pick<CatalogueCollectionRow, "title" | "status">,
  items: readonly Pick<CatalogueCollectionItemRow, "product_id" | "sort_order" | "is_featured">[],
  opts: { assetProtectionLockConfirmed: boolean },
): CloneDecision {
  if (!APPROVED_TEMPLATE_STATUSES.has(template.status)) {
    return {
      ok: false,
      reason: "template_not_approved",
      message: "Only an approved (published) collection can be used as a template.",
    };
  }
  if (items.length === 0) {
    return { ok: false, reason: "template_empty", message: "The template has no products." };
  }
  if (!opts.assetProtectionLockConfirmed) {
    return {
      ok: false,
      reason: "asset_protection_lock_unconfirmed",
      message:
        "Confirm the Zero-Modification Asset Protection Lock applies to the copy before cloning.",
    };
  }
  const ordered = [...items].sort((a, b) => a.sort_order - b.sort_order);
  return {
    ok: true,
    title: `Copy of ${template.title}`,
    items: ordered.map((item, index) => ({
      product_id: item.product_id,
      sort_order: index,
      is_featured: item.is_featured,
    })),
  };
}

export type DiffMarker = "added" | "removed" | "moved" | "featured_changed" | "unchanged";

export type DiffEntry = { product_id: string; marker: DiffMarker };

type DiffInput = Pick<CatalogueCollectionItemRow, "product_id" | "sort_order" | "is_featured">;

/** Compare a working collection to the template it was cloned from. */
export function diffAgainstTemplate(
  template: readonly DiffInput[],
  current: readonly DiffInput[],
): { entries: DiffEntry[]; counts: Record<DiffMarker, number> } {
  const rank = (rows: readonly DiffInput[]) =>
    new Map([...rows].sort((a, b) => a.sort_order - b.sort_order).map((r, i) => [r.product_id, i]));
  const templateRank = rank(template);
  const currentRank = rank(current);
  const templateById = new Map(template.map((r) => [r.product_id, r]));
  const entries: DiffEntry[] = [];

  for (const row of [...current].sort((a, b) => a.sort_order - b.sort_order)) {
    const before = templateById.get(row.product_id);
    let marker: DiffMarker = "unchanged";
    if (!before) marker = "added";
    else if (templateRank.get(row.product_id) !== currentRank.get(row.product_id)) marker = "moved";
    else if (before.is_featured !== row.is_featured) marker = "featured_changed";
    entries.push({ product_id: row.product_id, marker });
  }
  const currentIds = new Set(current.map((r) => r.product_id));
  for (const row of template) {
    if (!currentIds.has(row.product_id))
      entries.push({ product_id: row.product_id, marker: "removed" });
  }
  const counts: Record<DiffMarker, number> = {
    added: 0,
    removed: 0,
    moved: 0,
    featured_changed: 0,
    unchanged: 0,
  };
  for (const e of entries) counts[e.marker] += 1;
  return { entries, counts };
}

export const DIFF_MARKER_LABEL: Record<Exclude<DiffMarker, "unchanged">, string> = {
  added: "+ Added",
  removed: "− Removed",
  moved: "↕ Moved",
  featured_changed: "★ Featured changed",
};

/** Non-zero change counts, in display order, for rendering diff markers. */
export function summarizeDiff(counts: Record<DiffMarker, number>) {
  return [
    { marker: "added" as const, label: DIFF_MARKER_LABEL.added, count: counts.added },
    { marker: "removed" as const, label: DIFF_MARKER_LABEL.removed, count: counts.removed },
    { marker: "moved" as const, label: DIFF_MARKER_LABEL.moved, count: counts.moved },
    {
      marker: "featured_changed" as const,
      label: DIFF_MARKER_LABEL.featured_changed,
      count: counts.featured_changed,
    },
  ].filter((row) => row.count > 0);
}
