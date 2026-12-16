import { insertProductMediaRow } from "@/features/productAuthority/productMediaPersistence";
import { supabase } from "@/integrations/supabase/client";
import {
  heroUrlWritePayload,
  latestApprovedHeroUrlFromMediaRows,
  resolveProductHeroUrl,
} from "@/lib/productImage";
import { writeFailure } from "@/lib/verifiedWrite";
import { mediaAssetsFromProductMedia, type ProductMediaRow } from "./mediaAssetsFromForm";
import { getMediaGovernanceMode, governedRequiredUploaderTypes } from "./mediaGovernanceMode";
import type { MediaAsset } from "./types";

export type DerivedMediaStatus = "approved" | "pending_approval" | "missing";

const PENDING_STATUSES = new Set(["raw", "pending", "pending_approval", "draft"]);

function rowIsApproved(row: ProductMediaRow): boolean {
  const s = String(row.status ?? "").toLowerCase();
  return s === "approved";
}

/**
 * Authoritative media_status derived only from persisted product_media rows.
 * Respects VITE_MEDIA_GOVERNANCE_MODE required slots (testing: hero only).
 */
export function deriveMediaStatusFromRows(
  rows: ProductMediaRow[],
  opts?: { fallbackHeroUrl?: string | null },
): DerivedMediaStatus {
  if (!rows.length) {
    const fallback = opts?.fallbackHeroUrl?.trim();
    const governedRequired = governedRequiredUploaderTypes();
    if (
      governedRequired?.length === 1 &&
      governedRequired[0] === "hero_image" &&
      fallback &&
      !fallback.includes("/_pdf_pages/")
    ) {
      return "approved";
    }
    return "missing";
  }

  const governedRequired = governedRequiredUploaderTypes();
  if (governedRequired) {
    const withUrl = rows.filter((r) => r.file_url);
    if (!withUrl.length) return "missing";

    for (const reqType of governedRequired) {
      const row = rows.find((r) => String(r.type ?? "").toLowerCase() === reqType && r.file_url);
      if (!row) {
        const fallback = opts?.fallbackHeroUrl?.trim();
        if (reqType === "hero_image" && fallback && !fallback.includes("/_pdf_pages/")) {
          continue;
        }
        return "missing";
      }
      if (!rowIsApproved(row)) return "pending_approval";
    }
    return "approved";
  }

  const withUrl = rows.filter((r) => r.file_url);
  if (!withUrl.length) return "missing";
  if (withUrl.every(rowIsApproved)) return "approved";
  if (withUrl.some(rowIsApproved)) return "pending_approval";
  return "pending_approval";
}

/** Hero URL from latest approved hero_image row only. */
export function deriveHeroUrlFromMediaRows(rows: ProductMediaRow[]): string | null {
  return latestApprovedHeroUrlFromMediaRows(rows);
}

/**
 * When product_media rows exist they are the sole source for readiness assets.
 * Form hero / media_status are not merged (prevents stale UI drift).
 */
export function authoritativeMediaAssets(
  productMediaRows: ProductMediaRow[],
  form?: Record<string, unknown>,
): MediaAsset[] {
  if (productMediaRows.length > 0) {
    return mediaAssetsFromProductMedia(productMediaRows);
  }
  const heroUrl = resolveProductHeroUrl(form ?? {});
  if (!heroUrl) return [];
  const ms = String(form?.media_status ?? "").toLowerCase();
  const status: MediaAsset["status"] =
    ms === "approved" ? "approved" : ms === "rejected" ? "rejected" : "pending_approval";
  return [{ type: "primary_image", url: heroUrl, status, source: "manual" }];
}

/** Sync products.hero_image_url + products.media_status from product_media authority. */
export async function syncProductMediaAuthority(
  productId: string,
  rows: ProductMediaRow[],
  opts?: { fallbackHeroUrl?: string | null },
): Promise<{ media_status: DerivedMediaStatus; hero_image_url: string | null }> {
  const fallbackHeroUrl = opts?.fallbackHeroUrl?.trim() || null;
  const media_status = deriveMediaStatusFromRows(rows, { fallbackHeroUrl });
  const hero_image_url = deriveHeroUrlFromMediaRows(rows) ?? fallbackHeroUrl;

  const syncResult = await supabase
    .from("products")
    .update({
      media_status,
      ...heroUrlWritePayload(hero_image_url),
    })
    .eq("id", productId)
    .select("id");

  const syncFailure = writeFailure(syncResult);
  if (syncFailure) throw new Error(syncFailure);

  return { media_status, hero_image_url };
}

/**
 * Direct master-write: finds the product_media row matching heroUrl and marks it
 * hero_image/approved, or inserts a fresh one if none exists yet. This is only the row-identity
 * half of designating a hero — it deliberately does NOT repair other rows or sync the `products`
 * columns itself; callers reconcile authority (repair + sync + publish) separately afterward via
 * `reconcileProductMediaAuthority` (productMediaMutationAuthority.ts), the one shared completion
 * pipeline every product-media mutation now funnels through.
 */
export async function applyHeroDesignation(productId: string, heroUrl: string): Promise<void> {
  const url = heroUrl.trim();
  if (!url) {
    throw new Error("Hero URL is required");
  }

  const { data: existing, error: loadErr } = await supabase
    .from("product_media")
    .select("*")
    .eq("product_id", productId)
    .order("created_at", { ascending: false });

  if (loadErr) throw new Error(loadErr.message);

  const rows: ProductMediaRow[] = existing ?? [];
  const match = rows.find((r) => String(r.file_url ?? "") === url);

  if (match?.id) {
    if (String(match.type ?? "").toLowerCase() !== "hero_image" || !rowIsApproved(match)) {
      const upResult = await supabase
        .from("product_media")
        .update({ type: "hero_image", status: "approved" })
        .eq("id", match.id)
        .select("id");
      const upFailure = writeFailure(upResult);
      if (upFailure) throw new Error(upFailure);
    }
  } else {
    const insertRes = await insertProductMediaRow({
      product_id: productId,
      file_url: url,
      type: "hero_image",
      status: "approved",
      alt_text: "hero_upload",
    });
    if (!insertRes.ok) throw new Error(insertRes.message);
  }
}

/**
 * Direct master-write repair: rows saved as raw/pending are upgraded to approved.
 * Fixes historical drift where uploads did not persist approved status.
 */
export async function repairDirectMasterMediaRows(
  productId: string,
  rows: ProductMediaRow[],
): Promise<ProductMediaRow[]> {
  const toRepair = rows.filter((r) => PENDING_STATUSES.has(String(r.status ?? "").toLowerCase()));
  if (!toRepair.length) return rows;

  const ids = toRepair.map((r) => r.id).filter(Boolean) as string[];
  if (!ids.length) return rows;

  const repairResult = await supabase
    .from("product_media")
    .update({ status: "approved" })
    .eq("product_id", productId)
    .in("id", ids)
    .select("id");

  // Never claim rows are approved locally unless the database actually changed them.
  const repairFailure = writeFailure(repairResult);
  if (repairFailure) {
    if (import.meta.env.DEV) console.warn("[media-authority-repair]", repairFailure);
    return rows;
  }

  // Only rows the database confirmed as changed are shown as approved.
  const changed = new Set((repairResult.data ?? []).map((row) => String(row.id)));
  return rows.map((r) => (changed.has(String(r.id)) ? { ...r, status: "approved" } : r));
}
