import type { SupabaseClient } from "@supabase/supabase-js";
import {
  buildStagingMediaPath,
  IMAGE_MIME_TYPES,
  submitMediaCatalogueDraft,
  uploadMediaFileToStorage,
  validateMediaFile,
} from "@/features/catalogueDrafts/mediaDraftBoundary";
import { supabase } from "@/integrations/supabase/client";
import type { CatalogueDraftRow, ExtendedDatabase } from "@/integrations/supabase/types.extensions";
import { hasPermission } from "@/shared/auth/centralPermissions";

const db = supabase as unknown as SupabaseClient<ExtendedDatabase>;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MEDIA_PERMISSION = "catalogue.media.submit";

type DraftReceipt = Pick<
  CatalogueDraftRow,
  "id" | "status" | "operation" | "target_record_id" | "submitted_by" | "payload"
>;

export type FastCreatePhotoReceipt = {
  id: string;
  status: CatalogueDraftRow["status"];
  productId: string | null;
  productName: string;
};

function isFastCreateReceipt(row: DraftReceipt, actor: string): boolean {
  const meta = row.payload?.fast_create_meta as { source?: unknown } | undefined;
  return row.submitted_by === actor && row.operation === "create" && meta?.source === "fast_create";
}

function toReceipt(row: DraftReceipt): FastCreatePhotoReceipt {
  const identity = row.payload?.identity as { product_name?: unknown } | undefined;
  return {
    id: row.id,
    status: row.status,
    productId:
      row.status === "approved" && UUID.test(row.target_record_id ?? "")
        ? row.target_record_id
        : null,
    productName:
      typeof identity?.product_name === "string" ? identity.product_name : "Product draft",
  };
}

/** Rejecting requests, synchronous SDK errors and invalid sessions all deny authority. */
function matchesCurrentActor(actor: string): Promise<boolean> {
  return Promise.resolve()
    .then(() => supabase.auth.getUser())
    .then(({ data, error }) => !error && data.user?.id === actor)
    .catch(() => false);
}

function requireActorMatch(matches: boolean): void {
  if (!matches) {
    throw new Error("Your account changed or your session expired. Sign in again.");
  }
}

function assertActor(actor: string): Promise<void> {
  return matchesCurrentActor(actor).then(requireActorMatch);
}

/** Only Core's persisted creation receipt establishes the target identity, never a client SKU. */
export async function fetchFastCreatePhotoReceipts(
  actor: string,
  draftId?: string,
): Promise<FastCreatePhotoReceipt[]> {
  await assertActor(actor);
  let query = db
    .from("catalogue_product_drafts")
    .select("id,status,operation,target_record_id,submitted_by,payload")
    .eq("submitted_by", actor)
    .eq("operation", "create");
  if (draftId !== undefined) {
    if (!UUID.test(draftId)) throw new Error("Invalid product draft reference.");
    query = query.eq("id", draftId);
  }
  const { data, error } = await query.order("submitted_at", { ascending: false }).limit(100);
  if (error) throw new Error("Could not read product approval status. Refresh and try again.");
  await assertActor(actor);
  return (data ?? [])
    .filter((row) => isFastCreateReceipt(row, actor) && (!draftId || row.id === draftId))
    .map(toReceipt);
}

async function requireApprovedTarget(
  actor: string,
  draftId: string,
  expectedProductId: string,
): Promise<string> {
  const receipts = await fetchFastCreatePhotoReceipts(actor, draftId);
  const receipt = receipts.find((row) => row.id === draftId);
  if (!receipt?.productId || receipt.productId !== expectedProductId) {
    throw new Error("A matching approved product record is required before submitting a photo.");
  }
  if (!(await hasPermission(MEDIA_PERMISSION))) {
    throw new Error("Media submission permission is required. Contact your administrator.");
  }
  const { data, error } = await supabase
    .from("products")
    .select("id,is_active")
    .eq("id", receipt.productId)
    .maybeSingle();
  if (error || !data || data.id !== receipt.productId || data.is_active !== true) {
    throw new Error("The approved product is unavailable. Refresh before submitting.");
  }
  await assertActor(actor);
  return receipt.productId;
}

async function assertNoPendingHero(actor: string, productId: string): Promise<void> {
  const { data, error } = await db
    .from("catalogue_media_submissions")
    .select("id")
    .eq("submitted_by", actor)
    .eq("status", "pending_approval")
    .eq("payload->>product_id", productId)
    .eq("payload->>requested_hero", "true")
    .limit(1);
  if (error)
    throw new Error("Could not confirm existing photo submissions. Refresh before retrying.");
  if (data?.length) throw new Error("A hero photo is already awaiting review for this product.");
}

/**
 * Stage only after Core has assigned an approved canonical product ID.
 * Storage and draft INSERT are independent operations: no public URL, direct master write,
 * automatic retry or client-side cleanup after an ambiguous write.
 */
export async function uploadFastCreateHero(
  file: File,
  actor: string,
  draftId: string,
  expectedProductId: string,
): Promise<{ draftId: string }> {
  const validationError = validateMediaFile(file, IMAGE_MIME_TYPES);
  if (validationError) throw new Error(validationError);
  const productId = await requireApprovedTarget(actor, draftId, expectedProductId);
  await assertNoPendingHero(actor, productId);
  await assertActor(actor);

  const extension = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
    "image/gif": "gif",
    "image/avif": "avif",
  }[file.type];
  if (!extension) throw new Error("Unsupported image type.");
  const path = buildStagingMediaPath(productId, `${crypto.randomUUID()}.${extension}`);

  try {
    const uploaded = await uploadMediaFileToStorage(path, file);
    if (uploaded.error || uploaded.data?.path !== path) {
      throw new Error("Private upload could not be confirmed.");
    }
    await requireApprovedTarget(actor, draftId, productId);
    await assertNoPendingHero(actor, productId);
    const result = await submitMediaCatalogueDraft(
      "create",
      {
        productId,
        operationIntent: "create",
        fileUrl: null,
        storagePath: path,
        type: "hero_image",
        altText: file.name,
        status: "raw",
        source: "upload",
        requestedHero: true,
      },
      null,
      actor,
    );
    if (result.ok && typeof result.draftId === "string" && UUID.test(result.draftId)) {
      return { draftId: result.draftId };
    }
    throw new Error("Media receipt could not be confirmed.");
  } catch {
    throw new Error(
      "Photo submission could not be confirmed. Private bytes may exist; contact a reviewer before retrying.",
    );
  }
}
