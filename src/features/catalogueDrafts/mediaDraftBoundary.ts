import { useEffect, useState } from "react";
import { buildMediaAudiencePayload } from "@/features/productBuilder/buildProductBuilderPayload";
import { supabase } from "@/integrations/supabase/client";
import type { Role } from "@/lib/permissions";
import { AI_STUDIO_MEDIA_BUCKET, AI_STUDIO_MEDIA_STAGING_BUCKET } from "@/lib/productImage";
import {
  canSubmitDraft,
  canWriteMasterDirectly,
  isCatalogueContributor,
} from "@/shared/auth/centralPermissions";
import { submitCatalogueDraft } from "./draftService";
import { draftTableMap } from "./draftTableMap";

export type MediaWriteMode = "direct" | "draft" | "readonly";

/** New file uploads always require private staging and review. */
export function shouldStageMediaUpload(mode: MediaWriteMode): boolean {
  return mode === "direct" || mode === "draft";
}

export type MediaOperationIntent =
  | "create"
  | "delete_request"
  | "set_hero"
  | "clear_hero"
  | "replace_hero"
  | "url_import";

export type MediaDraftPayloadInput = {
  productId: string | null;
  operationIntent: MediaOperationIntent;
  fileUrl?: string | null;
  storagePath?: string | null;
  type?: string | null;
  angle?: string | null;
  altText?: string | null;
  status?: string | null;
  source?: string | null;
  requestedHero?: boolean;
  /** For an AI-cleaned photo: the draft id of the real photo it was made from. */
  originalDraftId?: string | null;
  /** Product Builder v1 (Core #727): omitted unless the operator chose one. */
  audience?: string | null;
  slotType?: string | null;
};

export const sanitizeMediaFileName = (fileName: string) =>
  fileName.replace(/[^a-zA-Z0-9._-]/g, "_");

export const buildDirectMediaPath = (folder: string, fileName: string) => {
  const ts = Date.now();
  return `products/${folder}/raw/${ts}-${sanitizeMediaFileName(fileName)}`;
};

export const buildStagingMediaPath = (folder: string, fileName: string) => {
  const ts = Date.now();
  return `products/${folder}/submissions/${ts}-${sanitizeMediaFileName(fileName)}`;
};

const buildMediaDraftPayload = (input: MediaDraftPayloadInput) => ({
  scope: "product_media_asset" as const,
  product_id: input.productId,
  operation_intent: input.operationIntent,
  file_url: input.fileUrl ?? null,
  storage_path: input.storagePath ?? null,
  type: input.type ?? null,
  angle: input.angle ?? null,
  alt_text: input.altText ?? null,
  status: input.status ?? "raw",
  source: input.source ?? null,
  requested_hero: input.requestedHero ?? false,
  ...(input.originalDraftId ? { original_draft_id: input.originalDraftId } : {}),
  ...buildMediaAudiencePayload({
    audience: input.audience ?? undefined,
    slot_type: input.slotType ?? undefined,
  }),
});

const mapIntentToDraftOperation = (
  intent: MediaOperationIntent,
): "create" | "update" | "delete_request" => {
  if (intent === "delete_request") return "delete_request";
  if (intent === "set_hero" || intent === "clear_hero") return "update";
  return "create";
};

// Mirrors the product-media storage bucket's server-side enforcement (Core migration
// 20260809210000_enforce_product_media_bucket_limits.sql) so the operator gets immediate
// feedback instead of a storage rejection after the file has already started uploading.
// This is a UX convenience only — the server-side bucket config is the actual control.
export const MAX_MEDIA_FILE_SIZE_BYTES = 52428800;
export const IMAGE_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/avif",
];
export const VIDEO_MIME_TYPES = ["video/mp4", "video/webm"];
export const ALLOWED_MEDIA_MIME_TYPES = [
  ...IMAGE_MIME_TYPES,
  ...VIDEO_MIME_TYPES,
  "application/pdf",
];

/**
 * `allowedTypes` narrows validation to what a specific input actually accepts (e.g. image-only
 * slots must reject a video/PDF even though the bucket as a whole permits it) — the `accept`
 * attribute on a file input is a UI hint only, never a validation boundary. Defaults to the full
 * bucket allowlist for callers with no narrower requirement.
 */
export const validateMediaFile = (
  file: File,
  allowedTypes: readonly string[] = ALLOWED_MEDIA_MIME_TYPES,
): string | null => {
  if (file.size === 0) return `"${file.name}" is empty. Choose the photo again.`;
  if (file.size > MAX_MEDIA_FILE_SIZE_BYTES) {
    return `"${file.name}" is too large (max 50 MiB).`;
  }
  if (!allowedTypes.includes(file.type)) {
    return `"${file.name}" has an unsupported file type (${file.type || "unknown"}).`;
  }
  return null;
};

/**
 * New binary uploads have no server-verifiable publication authority yet.
 * Client-supplied "approved" (including required and hero slots) is NOT proof
 * of reviewer approval. Block every new direct public Storage upload until
 * governed private staging and signed publication are certified (Core #484).
 */
export const publicMediaUploadBlockReason = (_status: string): string =>
  "Unapproved product photography cannot be uploaded into public Storage. Private staging and signed review must first be certified (Core #484).";

/**
 * Exact server-side layout enforced by the Core storage policy
 * `studio_staging_upload_staff_owned_v1`: products/{product_id_or_sku}/submissions/{file}.
 * Anything else (including the legacy products/{id}/raw/... direct layout) is refused here,
 * mirroring the server so an operator gets a clear message instead of an RLS rejection.
 */
const PRIVATE_STAGING_PATH = /^products\/[^/\\]+\/submissions\/[^/\\]+$/;

export const isPrivateStagingMediaPath = (path: string): boolean =>
  PRIVATE_STAGING_PATH.test(path) && !path.split("/").some((segment) => segment === "..");

/**
 * Fail-closed upload boundary. The ONLY object write permitted is a new object in the
 * PRIVATE `product-media-staging` bucket at the exact staging layout. Still refused, before
 * any Storage client is opened: every write to the public bucket, any legacy `raw` layout,
 * and any caller-asserted "approved" status (client-supplied approval is not authority).
 * Publication (reviewer promotion to a public approved asset) remains a separate Core step
 * (Core #484); Core's publication hold also refuses approval of drafts that reference staged
 * bytes, so a staged upload is evidence for review, never a live asset.
 * `upsert` is always false: the Core policy grants INSERT only, never overwrite.
 */
export const uploadMediaFileToStorage = async (
  path: string,
  file: File,
  publicationStatus = "raw",
): Promise<{ data: { path: string } | null; error: Error | null }> => {
  if (publicationStatus === "approved" || !isPrivateStagingMediaPath(path)) {
    return { data: null, error: new Error(publicMediaUploadBlockReason(publicationStatus)) };
  }
  const invalid = validateMediaFile(file);
  if (invalid) return { data: null, error: new Error(invalid) };

  const { data, error } = await supabase.storage
    .from(AI_STUDIO_MEDIA_STAGING_BUCKET)
    .upload(path, file, { upsert: false, contentType: file.type, cacheControl: "3600" });
  if (error) return { data: null, error: new Error(error.message) };
  return { data: { path: data?.path ?? path }, error: null };
};

export const getMediaPublicUrl = (path: string) =>
  supabase.storage.from(AI_STUDIO_MEDIA_BUCKET).getPublicUrl(path).data.publicUrl;

export const submitMediaCatalogueDraft = async (
  intent: MediaOperationIntent,
  input: MediaDraftPayloadInput,
  targetRecordId?: string | null,
  expectedSubmitterId?: string,
) =>
  submitCatalogueDraft({
    draftType: "media",
    operation: mapIntentToDraftOperation(intent),
    payload: buildMediaDraftPayload(input),
    targetRecordId: targetRecordId ?? null,
    expectedSubmitterId,
  });

export type CatalogueMediaPermissionChecks = {
  canWriteMasterDirectly: () => Promise<boolean>;
  isCatalogueContributor: () => Promise<boolean>;
  canSubmitDraft: (permission: string) => Promise<boolean>;
};

/**
 * UI permission projection only; Core RLS/RPC must still authorize every write.
 * Failure to resolve permissions must never preserve a prior editable mode.
 */
export async function resolveCatalogueMediaWriteMode(
  _roles: readonly Role[],
  checks: CatalogueMediaPermissionChecks = {
    canWriteMasterDirectly,
    isCatalogueContributor,
    canSubmitDraft,
  },
): Promise<MediaWriteMode> {
  try {
    // Contextual role labels cannot override production product_media RLS.
    // Keep `roles` in the signature for hook compatibility and role revalidation.
    if (await checks.canWriteMasterDirectly()) return "direct";
    if (!(await checks.isCatalogueContributor())) return "readonly";
    return (await checks.canSubmitDraft(draftTableMap.media.permission)) ? "draft" : "readonly";
  } catch {
    return "readonly";
  }
}

export function useCatalogueMediaWriteMode(roles: Role[]) {
  const [writeMode, setWriteMode] = useState<MediaWriteMode>("readonly");

  useEffect(() => {
    let current = true;
    // An account or role switch immediately invalidates the previous edit mode.
    setWriteMode("readonly");
    void resolveCatalogueMediaWriteMode(roles).then((resolved) => {
      if (current) setWriteMode(resolved);
    });
    return () => {
      // An older permission RPC must never re-grant editing after a role switch/unmount.
      current = false;
    };
  }, [roles]);

  const canMutate = writeMode === "direct" || writeMode === "draft";

  return { writeMode, canMutate };
}
