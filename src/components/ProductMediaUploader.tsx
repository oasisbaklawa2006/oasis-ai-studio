import {
  AlertTriangle,
  Camera,
  Link2,
  Loader2,
  Star,
  StarOff,
  Trash2,
  Upload,
  Video,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { MediaAudienceSelector } from "@/components/MediaAudienceSelector";
import { MediaPreviewImage } from "@/components/MediaPreviewImage";
import { MediaPreviewVideo } from "@/components/MediaPreviewVideo";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/contexts/AuthContext";
import {
  buildDirectMediaPath,
  buildStagingMediaPath,
  getMediaPublicUrl,
  IMAGE_MIME_TYPES,
  type MediaOperationIntent,
  shouldStageMediaUpload,
  submitMediaCatalogueDraft,
  uploadMediaFileToStorage,
  useCatalogueMediaWriteMode,
  VIDEO_MIME_TYPES,
  validateMediaFile,
} from "@/features/catalogueDrafts/mediaDraftBoundary";
import { FromLibrary } from "@/features/mediaLibrary/FromLibrary";
import type { ProductMediaRow } from "@/features/mediaReadiness/mediaAssetsFromForm";
import {
  applyHeroDesignation,
  deriveMediaStatusFromRows,
} from "@/features/mediaReadiness/mediaAuthorityContract";
import { isTestingMediaGovernance } from "@/features/mediaReadiness/mediaGovernanceDisplay";
import {
  GOVERNANCE_REQUIRED_UPLOADER_TYPES,
  getMediaGovernanceMode,
  RECOMMENDED_UPLOADER_TYPES,
} from "@/features/mediaReadiness/mediaGovernanceMode";
import {
  beginProductMediaOperation,
  fetchProductMediaRows,
  getCachedProductMediaAuthority,
  publishProductMediaAuthority,
  reconcileProductMediaAuthority,
  refreshProductMediaAuthorityReadOnly,
  subscribeToProductMediaAuthority,
} from "@/features/productAuthority/productMediaMutationAuthority";
import {
  formatMediaStorageError,
  insertProductMediaRow,
  mediaTypeLabel,
} from "@/features/productAuthority/productMediaPersistence";
import { isSupersededById } from "@/features/productAuthority/requestRace";
import { MEDIA_AUDIENCES, MEDIA_SLOT_TYPES } from "@/features/productBuilder/contract";
import { supabase } from "@/integrations/supabase/client";
import type { Role } from "@/lib/permissions";
import { heroUrlWritePayload } from "@/lib/productImage";
import { writeFailure } from "@/lib/verifiedWrite";

const MEDIA_TYPES = [
  "raw_photo",
  "hero_image",
  "white_background",
  "lifestyle",
  "closeup",
  "side_angle",
  "top_angle",
  "45_angle",
  "hamper_open",
  "hamper_closed",
  "video",
  "label_image",
  "source_pdf_page",
] as const;

type MediaType = (typeof MEDIA_TYPES)[number];

function requiredReadinessSlots(): MediaType[] {
  const mode = getMediaGovernanceMode();
  if (mode === "production") {
    return ["hero_image", "white_background", "closeup"];
  }
  return [...GOVERNANCE_REQUIRED_UPLOADER_TYPES[mode]] as MediaType[];
}

function recommendedReadinessSlots(): MediaType[] {
  const mode = getMediaGovernanceMode();
  if (mode === "production") return [];
  const required = new Set(requiredReadinessSlots());
  return RECOMMENDED_UPLOADER_TYPES.filter(
    (t) => MEDIA_TYPES.includes(t as MediaType) && !required.has(t as MediaType),
  ) as MediaType[];
}

const isRequiredSlot = (t: MediaType) => requiredReadinessSlots().includes(t);

const slotFilled = (media: ProductMediaRow[], slot: MediaType) =>
  media.some((m) => m.type === slot && m.status === "approved");

interface Props {
  productId: string;
  productSku?: string | null;
  currentHero?: string | null;
  /** hero-only: compact hero upload for Status sidebar / testing governance */
  variant?: "full" | "hero-only";
}

const isPdfPage = (url?: string | null) => !!url && url.includes("/_pdf_pages/");

const MEDIA_DRAFT_SUCCESS =
  "Media change submitted for approval. Approved media will appear here after review.";

export function ProductMediaUploader({
  productId,
  productSku,
  currentHero,
  variant = "full",
}: Props) {
  const heroOnly = variant === "hero-only";
  const testingMode = isTestingMediaGovernance();
  const { roles } = useAuth();
  const { writeMode, canMutate } = useCatalogueMediaWriteMode(roles as Role[]);
  // `media` is a thin, passive mirror of the ONE shared product-media authority
  // (productMediaMutationAuthority.ts) — never a second, independently-drifting model. It is
  // populated by (a) an initial display fetch/cache-read below and (b) the subscription below,
  // which applies every reconciled result for this exact product regardless of this component's
  // own mount state at the time the underlying mutation committed.
  const [media, setMedia] = useState<ProductMediaRow[]>([]);
  const [uploading, setUploading] = useState(false);
  const [type, setType] = useState<MediaType>("hero_image");
  // Product Builder v1: blank keeps Core's default (consumer catalogue).
  const [audience, setAudience] = useState<string>("");
  const [slotType, setSlotType] = useState<string>("");
  const [urlInput, setUrlInput] = useState("");
  const [pendingNotices, setPendingNotices] = useState<{ id: string; text: string }[]>([]);
  const galleryRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLInputElement>(null);
  const slotInputRef = useRef<HTMLInputElement>(null);
  const [slotUploadTarget, setSlotUploadTarget] = useState<MediaType | null>(null);

  const storageFolder = productSku || productId;

  // Used only to decide (a) whether a passive display read that resolves late is still worth
  // applying to this component's own local state, and (b) whether a product-specific success toast
  // would misleadingly describe whatever the UI now shows after the operator has moved on to a
  // different product. Neither of these gates reconciliation itself — see
  // productMediaMutationAuthority.ts's module doc for why a committed write must never be
  // suppressed merely because this component unmounted or moved on.
  const uploadGeneration = useRef(0);
  const mediaReadGeneration = useRef(0);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      uploadGeneration.current += 1;
      mediaReadGeneration.current += 1;
    };
  }, []);
  const productIdRef = useRef(productId);
  productIdRef.current = productId;
  const isSupersededByProductSwitch = useCallback(
    (requestProductId: string) => isSupersededById(requestProductId, productIdRef.current),
    [],
  );

  // This component may be reused for another product while an async request
  // is in flight. Reset only product-local form state on an actual ID change.
  const formProductIdRef = useRef(productId);
  useEffect(() => {
    if (formProductIdRef.current !== productId) {
      formProductIdRef.current = productId;
      setUrlInput("");
      setPendingNotices([]);
      uploadGeneration.current += 1;
      mediaReadGeneration.current += 1;
      setUploading(false);
    }
  }, [productId]);

  // Passive initial display fetch — a READ, so (per the lifecycle rules this module documents) it
  // may be safely ignored once superseded by a product switch. Prefers any already-reconciled
  // authority for this product over its own raw read, so a fetch that happens to resolve after a
  // mutation's own reconciliation never regresses the display back to pre-mutation data.
  useEffect(() => {
    let cancelled = false;
    const readGeneration = ++mediaReadGeneration.current;
    const cached = getCachedProductMediaAuthority(productId);
    if (cached) setMedia(cached.rows);
    fetchProductMediaRows(productId)
      .then((rows) => {
        if (
          cancelled ||
          !mounted.current ||
          readGeneration !== mediaReadGeneration.current ||
          isSupersededByProductSwitch(productId)
        ) {
          return;
        }
        const stillCached = getCachedProductMediaAuthority(productId);
        setMedia(stillCached ? stillCached.rows : rows);
      })
      .catch(() => {
        // Passive display fetch only — a failure here just means the list may lag until the next
        // reconciled result publishes; no user-facing error surface existed for this before either.
      });
    return () => {
      cancelled = true;
    };
  }, [productId, isSupersededByProductSwitch]);

  // Mirrors the shared authority for the rest of this component's lifetime, independent of the
  // effect above — a committed mutation (this instance's own, or another instance's, e.g. Full
  // Editor's) always reaches every subscriber, never suppressed by any component's mount state.
  useEffect(() => {
    return subscribeToProductMediaAuthority((result) => {
      if (!mounted.current || result.productId !== productIdRef.current) return;
      mediaReadGeneration.current += 1;
      setMedia(result.rows);
    });
  }, []);

  /** Refreshes this component's own display only — used by draft-mode paths, which must never
   * write direct authority (that would bypass the approval workflow). Returns null when stale;
   * committed operations publish through the independent read-only recovery pipeline below. */
  const refreshLocalMediaView = async (): Promise<ProductMediaRow[] | null> => {
    const requestProductId = productId;
    if (!mounted.current || isSupersededByProductSwitch(requestProductId)) return null;
    const readGeneration = ++mediaReadGeneration.current;
    try {
      const rows = await fetchProductMediaRows(requestProductId);
      // Cleanup invalidates this generation even on unmount and StrictMode remount.
      if (
        readGeneration !== mediaReadGeneration.current ||
        isSupersededByProductSwitch(requestProductId)
      ) {
        return null;
      }
      setMedia(rows);
      return rows;
    } catch {
      // Best-effort passive refresh only, matching the pre-existing behavior this replaces.
      return null;
    }
  };

  // A committed write must be visible to other subscribers even after this uploader unmounts.
  // Keep the read-only recovery independent of component-owned state or request generations.
  const fallbackAfterReconcileFailure = async (requestProductId: string, operationId: number) => {
    try {
      await refreshProductMediaAuthorityReadOnly(requestProductId, operationId);
    } catch {
      // Recovery is best effort; never repeat a committed write.
    }
  };

  const applyDirectHeroAuthority = async (url: string) => {
    const requestProductId = productId;
    const operationId = beginProductMediaOperation(requestProductId);
    try {
      await applyHeroDesignation(requestProductId, url);
      await reconcileProductMediaAuthority(requestProductId, operationId, {
        fallbackHeroUrl: url,
        repair: true,
      });
    } catch (err) {
      // Bugbot-caught: every caller of this shared hero-designation primitive (uploadToSlot's and
      // upload()'s hero-upload branches, setAsHeroDirect/setAsHero, addFromUrl) needs the same
      // fallback if reconciliation fails after applyHeroDesignation's row write already committed —
      // fixed once here at the root instead of duplicating it at each call site, which is exactly how
      // setAsHeroDirect was missed in an earlier round. Callers still decide their own toast wording.
      await fallbackAfterReconcileFailure(requestProductId, operationId);
      throw err;
    }
  };

  useEffect(() => {
    const required = requiredReadinessSlots();
    const nextMissing = required.find((slot) => !slotFilled(media, slot));
    if (nextMissing) setType(nextMissing);
    else if (!media.some((m) => m.type === "hero_image" || m.file_url === currentHero)) {
      setType("hero_image");
    }
  }, [media, currentHero]);

  const submitDraft = async (
    intent: MediaOperationIntent,
    fields: {
      fileUrl?: string | null;
      storagePath?: string | null;
      type?: string | null;
      angle?: string | null;
      altText?: string | null;
      status?: string | null;
      source?: string | null;
      requestedHero?: boolean;
    },
    targetRecordId?: string | null,
  ) => {
    return submitMediaCatalogueDraft(
      intent,
      {
        productId,
        operationIntent: intent,
        fileUrl: fields.fileUrl,
        storagePath: fields.storagePath,
        type: fields.type,
        angle: fields.angle,
        altText: fields.altText,
        status: fields.status,
        source: fields.source,
        requestedHero: fields.requestedHero,
        audience: audience || null,
        slotType: slotType || null,
      },
      targetRecordId,
    );
  };

  const persistMediaRow = async (
    file: File,
    url: string,
    mediaType: MediaType,
    status: string,
    asHero = false,
  ): Promise<boolean> => {
    const directApproved = writeMode !== "draft" && (isRequiredSlot(mediaType) || asHero);
    const insertRes = await insertProductMediaRow({
      product_id: productId,
      file_url: url,
      type: mediaType,
      angle: mediaType.includes("angle") || mediaType === "closeup" ? mediaType : null,
      alt_text: file.name,
      status: directApproved ? "approved" : status,
      ...(audience ? { audience } : {}),
      ...(slotType ? { slot_type: slotType } : {}),
    });
    if (!insertRes.ok) {
      toast.error(insertRes.message);
      return false;
    }
    return true;
  };

  const uploadFileDirect = async (
    file: File,
    asHero = false,
    isVideo = false,
  ): Promise<string | null> => {
    const path = buildDirectMediaPath(storageFolder, file.name);
    const mediaType: MediaType = isVideo ? "video" : asHero ? "hero_image" : type;
    const publicationStatus = isRequiredSlot(mediaType) || asHero ? "approved" : "raw";
    const { error: upErr } = await uploadMediaFileToStorage(path, file, publicationStatus);
    if (upErr) {
      toast.error(formatMediaStorageError(upErr));
      return null;
    }
    const url = getMediaPublicUrl(path);
    const saved = await persistMediaRow(file, url, mediaType, publicationStatus, asHero);
    if (!saved) return null;
    return url;
  };

  const uploadFileDraft = async (
    file: File,
    intent: MediaOperationIntent,
    uploadRequest: number,
    opts: {
      isVideo?: boolean;
      asHeroType?: boolean;
      mediaType?: MediaType;
      targetRecordId?: string | null;
    } = {},
  ) => {
    const requestProductId = productId;
    const path = buildStagingMediaPath(storageFolder, file.name);
    const { error: upErr } = await uploadMediaFileToStorage(path, file);
    if (upErr) {
      toast.error(formatMediaStorageError(upErr));
      return false;
    }
    const operationId = beginProductMediaOperation(requestProductId);
    // The bytes are in the PRIVATE staging bucket: never mint a public URL for them.
    // Review references the staged storage path only.
    const mediaType = opts.isVideo
      ? "video"
      : (opts.mediaType ?? (opts.asHeroType ? "hero_image" : type));
    // Draft submission must not create a product_media row. Core approval
    // creates governed approved media, never the contributor's draft upload.
    const res = await submitDraft(
      intent,
      {
        fileUrl: null,
        storagePath: path,
        type: mediaType,
        angle: mediaType.includes("angle") || mediaType === "closeup" ? mediaType : null,
        altText: file.name,
        status: "raw",
        source: "upload",
        requestedHero:
          intent === "replace_hero" ||
          intent === "set_hero" ||
          (intent === "create" && mediaType === "hero_image"),
      },
      opts.targetRecordId,
    );
    if (!res.ok) {
      toast.error(res.message);
      await fallbackAfterReconcileFailure(requestProductId, operationId);
      return false;
    }
    if (
      mounted.current &&
      uploadGeneration.current === uploadRequest &&
      !isSupersededByProductSwitch(requestProductId)
    ) {
      const notice = {
        id: crypto.randomUUID(),
        text: `${file.name} — pending approval (not live until reviewed)`,
      };
      setPendingNotices((prev) => [...prev, notice]);
    }
    await fallbackAfterReconcileFailure(requestProductId, operationId);
    return true;
  };

  const uploadToSlot = async (
    files: FileList | readonly File[] | null,
    slot: MediaType,
  ): Promise<boolean> => {
    if (!files?.length || !canMutate) return false;
    const validationError = validateMediaFile(files[0], IMAGE_MIME_TYPES);
    if (validationError) {
      toast.error(validationError);
      if (slotInputRef.current) slotInputRef.current.value = "";
      return false;
    }
    const uploadRequest = ++uploadGeneration.current;
    setUploading(true);
    setType(slot);
    try {
      const asHero = slot === "hero_image";
      if (shouldStageMediaUpload(writeMode)) {
        const intent = asHero ? "replace_hero" : "create";
        const ok = await uploadFileDraft(files[0], intent, uploadRequest, {
          asHeroType: asHero,
          mediaType: slot,
        });
        if (
          ok &&
          mounted.current &&
          uploadGeneration.current === uploadRequest &&
          !isSupersededByProductSwitch(productId)
        ) {
          toast.success(MEDIA_DRAFT_SUCCESS);
        }
        return ok;
      }
      const requestProductId = productId;
      const url = await uploadFileDirect(files[0], asHero, false);
      if (url && asHero) {
        try {
          // applyDirectHeroAuthority now does its own best-effort local refresh + no-write
          // subscriber publish before rethrowing on failure — this catch only surfaces the error.
          await applyDirectHeroAuthority(url);
          // Only demote the former PDF hero AFTER the new upload and hero
          // designation succeed. A rejected upload must leave the old row
          // untouched; never rewrite a previous product after a tab switch.
          if (
            !isSupersededByProductSwitch(requestProductId) &&
            currentHero &&
            isPdfPage(currentHero)
          ) {
            const { error: demoteError } = await supabase
              .from("product_media")
              .update({ type: "source_pdf_page", status: "reference_only" })
              .eq("product_id", requestProductId)
              .eq("file_url", currentHero);
            if (demoteError) throw demoteError;
            // Reflect the second successful mutation without another direct write.
            await fallbackAfterReconcileFailure(
              requestProductId,
              beginProductMediaOperation(requestProductId),
            );
          }
          // Bugbot-caught: applyDirectHeroAuthority already silently no-ops once the operator has
          // switched products mid-request, but this toast still fired unconditionally — misleadingly
          // implying the hero designation applied to whatever product is on screen now, when it may
          // have applied to the previous one instead. A bare Media-tab close (no product switch)
          // does not make this toast untrue, so only the product-switch check gates it.
          if (!isSupersededByProductSwitch(requestProductId)) toast.success("Hero image uploaded");
        } catch {
          if (!isSupersededByProductSwitch(requestProductId)) {
            toast.error(
              "Hero image saved, but syncing the gallery failed — refreshed with a best-effort read instead.",
            );
          }
        }
      } else if (url) {
        const operationId = beginProductMediaOperation(requestProductId);
        try {
          await reconcileProductMediaAuthority(requestProductId, operationId);
          if (!isSupersededByProductSwitch(requestProductId)) {
            toast.success(`${mediaTypeLabel(slot)} uploaded`);
          }
        } catch {
          // Bugbot-caught: this catch previously only called refreshLocalMediaView (local state
          // only), never publishing to subscribers — so cross-page media state stayed stale after a
          // successful storage/DB write. fallbackAfterReconcileFailure does the same passive read but
          // also publishes the pure-derived result, without another write.
          await fallbackAfterReconcileFailure(requestProductId, operationId);
          if (!isSupersededByProductSwitch(requestProductId)) {
            toast.error(
              `${mediaTypeLabel(slot)} saved, but syncing the gallery failed — refreshed with a best-effort read instead.`,
            );
          }
        }
      }
      return Boolean(url);
    } finally {
      if (uploadGeneration.current === uploadRequest && productIdRef.current === productId) {
        setUploading(false);
        if (slotInputRef.current) slotInputRef.current.value = "";
        setSlotUploadTarget(null);
      }
    }
  };

  const upload = async (
    files: FileList | readonly File[] | null,
    isVideo = false,
  ): Promise<boolean> => {
    if (!files || files.length === 0 || !canMutate) return false;
    const allowedTypes = isVideo ? VIDEO_MIME_TYPES : IMAGE_MIME_TYPES;
    for (const file of Array.from(files)) {
      const validationError = validateMediaFile(file, allowedTypes);
      if (validationError) {
        toast.error(validationError);
        return false;
      }
    }
    const uploadRequest = ++uploadGeneration.current;
    setUploading(true);
    let lastUrl = "";
    try {
      if (shouldStageMediaUpload(writeMode)) {
        let submitted = 0;
        for (const file of Array.from(files)) {
          if (
            !mounted.current ||
            uploadGeneration.current !== uploadRequest ||
            isSupersededByProductSwitch(productId)
          ) {
            break;
          }
          const ok = await uploadFileDraft(file, "create", uploadRequest, { isVideo });
          if (ok) submitted += 1;
        }
        if (
          submitted > 0 &&
          mounted.current &&
          uploadGeneration.current === uploadRequest &&
          !isSupersededByProductSwitch(productId)
        ) {
          toast.success(
            `${submitted} media submission${submitted === 1 ? "" : "s"} uploaded and submitted for approval.`,
          );
          await refreshLocalMediaView();
        }
        return submitted > 0;
      }

      const requestProductId = productId;
      // Reserve an operation only after a real successful upload. Failed
      // uploads must not supersede an earlier committed mutation.
      let operationId: number | null = null;
      let uploadedCount = 0;
      for (const file of Array.from(files)) {
        const url = await uploadFileDirect(file, false, isVideo);
        if (url) {
          if (operationId === null) {
            operationId = beginProductMediaOperation(requestProductId);
          }
          lastUrl = url;
          uploadedCount += 1;
        }
      }
      // No successful upload means no authority reservation or write. Let
      // earlier committed mutations finish their own reconciliation.
      if (uploadedCount === 0 || operationId === null) return false;
      // Bugbot-caught: same gap as uploadToSlot above — the file(s) already committed via
      // uploadFileDirect. Split into two branches (rather than one shared try/catch) so the
      // fallback for a plain reconcile failure uses this call's own operationId, instead of
      // redundantly racing applyDirectHeroAuthority's internal fallback, which already ran under
      // its own (newer) operationId before rethrowing.
      if (!isVideo && (!currentHero || isPdfPage(currentHero)) && lastUrl) {
        try {
          // applyDirectHeroAuthority now does its own best-effort local refresh + no-write
          // subscriber publish before rethrowing on failure — this catch only surfaces the error.
          await applyDirectHeroAuthority(lastUrl);
          if (!isSupersededByProductSwitch(requestProductId)) {
            toast.success(`${uploadedCount} file(s) uploaded`);
          }
        } catch {
          if (!isSupersededByProductSwitch(requestProductId)) {
            toast.error(
              `${uploadedCount} file(s) saved, but syncing the gallery failed — refreshed with a best-effort read instead.`,
            );
          }
        }
      } else {
        try {
          await reconcileProductMediaAuthority(requestProductId, operationId);
          if (!isSupersededByProductSwitch(requestProductId)) {
            toast.success(`${uploadedCount} file(s) uploaded`);
          }
        } catch {
          await fallbackAfterReconcileFailure(requestProductId, operationId);
          if (!isSupersededByProductSwitch(requestProductId)) {
            toast.error(
              `${uploadedCount} file(s) saved, but syncing the gallery failed — refreshed with a best-effort read instead.`,
            );
          }
        }
      }
      return true;
    } finally {
      if (uploadGeneration.current === uploadRequest && productIdRef.current === productId) {
        setUploading(false);
        if (galleryRef.current) galleryRef.current.value = "";
        if (cameraRef.current) cameraRef.current.value = "";
        if (videoRef.current) videoRef.current.value = "";
      }
    }
  };

  const setAsHeroDirect = async (url: string) => {
    await applyDirectHeroAuthority(url);
  };

  const setAsHero = async (m: ProductMediaRow) => {
    if (!canMutate || uploading) return;

    if (writeMode === "draft") {
      const uploadRequest = ++uploadGeneration.current;
      setUploading(true);
      try {
        const res = await submitDraft(
          "set_hero",
          {
            fileUrl: m.file_url,
            type: m.type,
            angle: m.angle,
            altText: m.alt_text,
            status: m.status,
            source: m.source ?? "gallery",
            requestedHero: true,
          },
          m.id,
        );
        if (!res.ok) {
          toast.error(res.message);
          return;
        }
        toast.success(MEDIA_DRAFT_SUCCESS);
      } finally {
        if (uploadGeneration.current === uploadRequest && productIdRef.current === productId)
          setUploading(false);
      }
      return;
    }

    const mediaUrl = m.file_url?.trim();
    if (!mediaUrl) {
      toast.error("Media URL is missing. Refresh the product and try again.");
      return;
    }
    const requestProductId = productId;
    try {
      await setAsHeroDirect(mediaUrl);
      // Bugbot-caught: same reasoning as uploadToSlot's hero-upload toast above — suppress only once
      // the operator has moved on to a different product since this click started, not merely for
      // closing the Media tab.
      if (!isSupersededByProductSwitch(requestProductId)) toast.success("Set as hero photo");
    } catch {
      // Bugbot-caught: this call went straight through applyDirectHeroAuthority with no error
      // handling at all — a reconciliation failure after the row write committed left the gallery
      // and subscribers stale with no user-facing signal. applyDirectHeroAuthority now does its own
      // best-effort fallback publish before rethrowing; this only needs to surface the error.
      if (!isSupersededByProductSwitch(requestProductId)) {
        toast.error(
          "Hero designated, but syncing the gallery failed — refreshed with a best-effort read instead.",
        );
      }
    }
  };

  const removeAsHero = async () => {
    if (!canMutate || uploading) return;
    if (!confirm("Remove this image as the hero photo? The image stays in the gallery.")) return;

    if (writeMode === "draft") {
      const uploadRequest = ++uploadGeneration.current;
      setUploading(true);
      try {
        const heroRow = media.find((m) => m.file_url === currentHero);
        const res = await submitDraft(
          "clear_hero",
          {
            fileUrl: currentHero ?? null,
            type: heroRow?.type ?? null,
            requestedHero: false,
          },
          heroRow?.id ?? null,
        );
        if (!res.ok) {
          toast.error(res.message);
          return;
        }
        toast.success(MEDIA_DRAFT_SUCCESS);
      } finally {
        if (uploadGeneration.current === uploadRequest && productIdRef.current === productId)
          setUploading(false);
      }
      return;
    }

    const requestProductId = productId;
    const operationId = beginProductMediaOperation(requestProductId);
    const clearResult = await supabase
      .from("products")
      .update(heroUrlWritePayload(null))
      .eq("id", productId)
      .select("id");
    const clearFailure = writeFailure(clearResult);
    if (clearFailure) return toast.error(clearFailure);
    // This mutation only overrides the `products.hero_image_url` column — it deliberately leaves
    // the underlying product_media row untouched ("the image stays in the gallery"), so a fresh
    // re-derive-from-rows (reconcileProductMediaAuthority) would immediately resurrect the old
    // hero from that still-approved row. publishProductMediaAuthority instead propagates exactly
    // what this write actually did (heroUrl: null, rows unchanged), while still going through the
    // same per-product sequencing guarantee against out-of-order completions.
    publishProductMediaAuthority(requestProductId, operationId, {
      heroUrl: null,
      mediaStatus: deriveMediaStatusFromRows(media, { fallbackHeroUrl: null }),
      rows: media,
    });
    // Bugbot-caught: the mutation itself always targets the product this click was for, so it
    // genuinely succeeded — but if the operator has since switched to a different product, a
    // "Hero cleared" toast shown against the *new* product's UI would misleadingly read as if it
    // applied to what's on screen right now.
    if (!isSupersededByProductSwitch(requestProductId)) toast.success("Hero cleared");
  };

  const remove = async (m: ProductMediaRow) => {
    if (!canMutate || uploading) return;
    const mediaId = m.id;
    if (!mediaId) {
      toast.error("Media row identity is missing. Refresh the product and try again.");
      return;
    }
    if (!confirm("Delete this photo permanently?")) return;

    if (writeMode === "draft") {
      const uploadRequest = ++uploadGeneration.current;
      setUploading(true);
      try {
        const res = await submitDraft(
          "delete_request",
          {
            fileUrl: m.file_url,
            type: m.type,
            angle: m.angle,
            altText: m.alt_text,
            status: m.status,
            // See setAsHero above - product_media has no `source` column, so this was always null.
            source: null,
          },
          mediaId,
        );
        if (!res.ok) {
          toast.error(res.message);
          return;
        }
        toast.success(
          "Delete request submitted for approval. This media stays visible until review.",
        );
      } finally {
        if (uploadGeneration.current === uploadRequest && productIdRef.current === productId)
          setUploading(false);
      }
      return;
    }

    const requestProductId = productId;
    const operationId = beginProductMediaOperation(requestProductId);
    const { error } = await supabase.from("product_media").delete().eq("id", mediaId);
    if (error) return toast.error(error.message);
    if (m.file_url === currentHero) {
      // Unlike removeAsHero, the row is genuinely gone now — re-deriving hero from what's actually
      // left in product_media (reconcileProductMediaAuthority) is correct here, not a resurrection
      // risk, and also correctly promotes an older approved hero row if one exists.
      await supabase.from("products").update(heroUrlWritePayload(null)).eq("id", productId);
    }
    try {
      await reconcileProductMediaAuthority(requestProductId, operationId);
      // Bugbot-caught: same reasoning as removeAsHero above — suppress the "Photo deleted" toast
      // only once the operator has moved on to a different product, so a success message never
      // appears to describe whatever the UI happens to show right now.
      if (!isSupersededByProductSwitch(requestProductId)) toast.success("Photo deleted");
    } catch {
      // Bugbot-caught: this delete path awaited reconcileProductMediaAuthority with no try/catch or
      // fallback, unlike every other mutation path in this file — the row delete (and optional hero
      // column clear) already committed, so a reconciliation failure here left subscribers with no
      // update and the operator with no error feedback.
      await fallbackAfterReconcileFailure(requestProductId, operationId);
      if (!isSupersededByProductSwitch(requestProductId)) {
        toast.error(
          "Photo deleted, but syncing the gallery failed — refreshed with a best-effort read instead.",
        );
      }
    }
  };

  const normalizeImageUrl = (raw: string): { url: string; warning?: string } => {
    const u = raw.trim();
    const driveFile = u.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/);
    const driveOpen = u.match(/[?&]id=([a-zA-Z0-9_-]+)/);
    if (u.includes("drive.google.com") || u.includes("googleusercontent.com")) {
      const id = driveFile?.[1] || driveOpen?.[1];
      if (id) {
        return {
          url: `https://lh3.googleusercontent.com/d/${id}=w1600`,
          warning:
            "Google Drive links can be unreliable. If the image fails to load, please upload the file directly instead.",
        };
      }
    }
    return { url: u };
  };

  const looksLikeImageUrl = (u: string) =>
    /\.(jpg|jpeg|png|webp|gif|avif|svg)(\?.*)?$/i.test(u) ||
    /supabase\.co\/storage/.test(u) ||
    /images\.unsplash\.com|cdn\.shopify\.com|imgix\.net|cloudinary\.com|imagekit\.io/.test(u);

  const addFromUrl = async () => {
    if (!canMutate || uploading) return;
    const raw = urlInput.trim();
    if (!raw) return toast.error("URL is required");
    if (!/^https?:\/\//i.test(raw)) return toast.error("URL must start with http:// or https://");
    const { url, warning } = normalizeImageUrl(raw);
    if (warning) toast.warning(warning);
    if (!looksLikeImageUrl(url) && !url.includes("drive.google.com")) {
      toast.warning(
        "This URL may not be a direct image link. Please use a direct image URL ending in .jpg, .jpeg, .png, .webp, or upload from gallery.",
      );
    }

    if (writeMode === "draft") {
      const requestProductId = productId;
      const uploadRequest = ++uploadGeneration.current;
      setUploading(true);
      try {
        const wantsHero = !currentHero || isPdfPage(currentHero);
        // Contributors may only request approval. Do not create an
        // authoritative raw media row before the governed review.
        const res = await submitDraft("url_import", {
          fileUrl: url,
          type,
          status: "raw",
          altText: "url_import",
          source: "url_import",
          requestedHero: wantsHero,
        });
        if (!res.ok) {
          if (!isSupersededByProductSwitch(requestProductId)) toast.error(res.message);
          return;
        }
        // A's submission can finish while the UI displays B. Never clear
        // B's URL or append A's pending notice to B's form.
        if (
          !mounted.current ||
          uploadGeneration.current !== uploadRequest ||
          isSupersededByProductSwitch(requestProductId)
        ) {
          return;
        }
        setUrlInput("");
        setPendingNotices((prev) => [
          ...prev,
          {
            id: crypto.randomUUID(),
            text: "URL import — submitted for approval (not live until review)",
          },
        ]);
        toast.success(MEDIA_DRAFT_SUCCESS);
        await refreshLocalMediaView();
      } finally {
        if (uploadGeneration.current === uploadRequest && productIdRef.current === productId)
          setUploading(false);
      }
      return;
    }

    const requestProductId = productId;
    const operationId = beginProductMediaOperation(requestProductId);
    const insertRes = await insertProductMediaRow({
      product_id: productId,
      file_url: url,
      type,
      status: isRequiredSlot(type) ? "approved" : "raw",
      alt_text: "url_import",
    });

    if (!insertRes.ok) {
      if (import.meta.env.DEV) console.error("[media-url-add]", insertRes.error, url);
      return toast.error(insertRes.message);
    }
    if (!isSupersededByProductSwitch(requestProductId)) setUrlInput("");
    // Bugbot-caught: this direct (non-draft) URL import inserted the row above, then called
    // applyDirectHeroAuthority/reconcileProductMediaAuthority with no try/catch at all — if
    // reconciliation threw after the insert committed, subscribers never learned about it and the
    // operator got no error toast. Split by branch (matching uploadToSlot/upload) so the plain
    // reconcile fallback uses this call's own operationId, not a stale one raced against
    // applyDirectHeroAuthority's own internal fallback.
    if (!currentHero || isPdfPage(currentHero)) {
      try {
        // applyDirectHeroAuthority now does its own best-effort local refresh + no-write
        // subscriber publish before rethrowing on failure — this catch only surfaces the error.
        await applyDirectHeroAuthority(url);
        if (!isSupersededByProductSwitch(requestProductId)) toast.success("Image added from URL");
      } catch {
        if (!isSupersededByProductSwitch(requestProductId)) {
          toast.error(
            "Image added, but syncing the gallery failed — refreshed with a best-effort read instead.",
          );
        }
      }
    } else {
      try {
        await reconcileProductMediaAuthority(requestProductId, operationId);
        if (!isSupersededByProductSwitch(requestProductId)) toast.success("Image added from URL");
      } catch {
        await fallbackAfterReconcileFailure(requestProductId, operationId);
        if (!isSupersededByProductSwitch(requestProductId)) {
          toast.error(
            "Image added, but syncing the gallery failed — refreshed with a best-effort read instead.",
          );
        }
      }
    }
  };

  const heroIsPdf = isPdfPage(currentHero);

  return (
    <div className="card-elevated p-4 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-xl">
            {heroOnly || testingMode ? "Hero image" : "Media"}
          </h2>
          <div className="text-xs text-muted-foreground">
            {writeMode === "readonly"
              ? "View only — you cannot upload or change media."
              : heroOnly || testingMode
                ? "Upload or replace the approved hero image for catalogue readiness."
                : "Upload from gallery or take a photo."}
          </div>
          {shouldStageMediaUpload(writeMode) && (
            <p className="text-xs text-muted-foreground mt-2 leading-relaxed">
              New file uploads are submitted for approval. Approved uploads appear here after
              review.
              {writeMode === "direct" &&
                " Deleting media and changing the hero take effect directly."}
            </p>
          )}
        </div>
      </div>

      {shouldStageMediaUpload(writeMode) && pendingNotices.length > 0 && (
        <div className="rounded-md border border-dashed bg-muted/20 p-3 space-y-1">
          <div className="text-xs font-medium">Pending approval (not live)</div>
          {pendingNotices.map((notice) => (
            <div key={notice.id} className="text-xs text-muted-foreground">
              {notice.text}
            </div>
          ))}
        </div>
      )}

      {heroIsPdf && (
        <div className="flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm">
          <AlertTriangle className="h-4 w-4 mt-0.5 text-warning shrink-0" />
          <div className="min-w-0">
            <div className="font-medium">Source PDF page image — not a final product photo</div>
            <div className="text-xs text-muted-foreground break-all">
              Replace it with a real product photo to publish.
            </div>
          </div>
        </div>
      )}

      {canMutate && (
        <div className="space-y-3">
          {!heroOnly && !testingMode && (
            <div className="text-sm font-medium">Required for readiness</div>
          )}
          {(heroOnly || testingMode) && currentHero && !heroIsPdf && (
            <div className="rounded-lg border overflow-hidden">
              <MediaPreviewImage
                url={currentHero}
                alt="Hero"
                className="w-full max-h-40 object-cover"
              />
            </div>
          )}
          <div
            className={`grid gap-2 ${heroOnly || testingMode ? "grid-cols-1 sm:grid-cols-2" : "sm:grid-cols-3"}`}
          >
            {(heroOnly || testingMode
              ? (["hero_image"] as MediaType[])
              : requiredReadinessSlots()
            ).map((slot) => {
              const filled = slotFilled(media, slot);
              return (
                <div key={slot} className="rounded-lg border p-3 space-y-2 bg-muted/20">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium">{mediaTypeLabel(slot)}</span>
                    <Badge variant={filled ? "default" : "outline"} className="text-xs">
                      {filled ? "approved" : "missing"}
                    </Badge>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant={filled ? "outline" : "default"}
                    disabled={uploading}
                    className="w-full"
                    onClick={() => {
                      setSlotUploadTarget(slot);
                      slotInputRef.current?.click();
                    }}
                  >
                    {uploading && slotUploadTarget === slot ? (
                      <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" />
                    ) : (
                      <Upload className="h-3.5 w-3.5 mr-1" />
                    )}
                    {filled ? "Replace" : "Upload"}
                  </Button>
                  <FromLibrary
                    size="sm"
                    label="From library"
                    productId={productId}
                    mediaType={slot}
                    disabled={uploading}
                    onPicked={(file) => uploadToSlot([file], slot)}
                  />
                </div>
              );
            })}
          </div>
          {!heroOnly && !testingMode && recommendedReadinessSlots().length > 0 && (
            <>
              <div className="text-sm font-medium text-muted-foreground">Recommended assets</div>
              <p className="text-xs text-muted-foreground">
                Optional until pilot signoff — do not block catalogue or Central sync.
              </p>
              <div className="grid sm:grid-cols-3 gap-2">
                {recommendedReadinessSlots()
                  .slice(0, 6)
                  .map((slot) => {
                    const filled = slotFilled(media, slot);
                    return (
                      <div key={slot} className="rounded-lg border border-dashed p-3 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-medium">{mediaTypeLabel(slot)}</span>
                          <Badge variant="outline" className="text-xs">
                            {filled ? "uploaded" : "recommended"}
                          </Badge>
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={uploading}
                          className="w-full"
                          onClick={() => {
                            setSlotUploadTarget(slot);
                            slotInputRef.current?.click();
                          }}
                        >
                          {uploading && slotUploadTarget === slot ? (
                            <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" />
                          ) : (
                            <Upload className="h-3.5 w-3.5 mr-1" />
                          )}
                          Upload
                        </Button>
                        <FromLibrary
                          size="sm"
                          label="From library"
                          productId={productId}
                          mediaType={slot}
                          disabled={uploading}
                          onPicked={(file) => uploadToSlot([file], slot)}
                        />
                      </div>
                    );
                  })}
              </div>
            </>
          )}
          <input
            ref={slotInputRef}
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => {
              if (slotUploadTarget) void uploadToSlot(e.target.files, slotUploadTarget);
            }}
          />
        </div>
      )}

      {canMutate && !heroOnly && !testingMode && (
        <div className="space-y-3">
          <div>
            <Label className="text-xs">Additional media type</Label>
            <select
              aria-label="Additional media type"
              className="w-full h-10 px-3 rounded-md border bg-background text-sm mt-1 disabled:opacity-50"
              value={type}
              disabled={uploading}
              onChange={(e) => setType(e.target.value as MediaType)}
            >
              {MEDIA_TYPES.filter((t) => t !== "video").map((t) => (
                <option key={t} value={t}>
                  {mediaTypeLabel(t)}
                </option>
              ))}
            </select>
          </div>

          <div
            className="grid grid-cols-1 sm:grid-cols-2 gap-2"
            data-testid="media-audience-controls"
          >
            <div>
              <Label className="text-xs">Audience</Label>
              <select
                aria-label="Audience"
                className="w-full h-10 px-3 rounded-md border bg-background text-sm mt-1 disabled:opacity-50"
                value={audience}
                disabled={uploading}
                onChange={(e) => {
                  setAudience(e.target.value);
                }}
              >
                <option value="">Default (consumer catalogue)</option>
                {MEDIA_AUDIENCES.map((a) => (
                  <option key={a} value={a}>
                    {a.replace(/_/g, " ")}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <Label className="text-xs">Slot</Label>
              <select
                aria-label="Slot"
                className="w-full h-10 px-3 rounded-md border bg-background text-sm mt-1 disabled:opacity-50"
                value={slotType}
                disabled={uploading}
                onChange={(e) => {
                  setSlotType(e.target.value);
                }}
              >
                <option value="">No slot</option>
                {MEDIA_SLOT_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t.replace(/_/g, " ")}
                  </option>
                ))}
              </select>
            </div>
            {audience === "internal_only" ||
            slotType === "label_proof" ||
            slotType === "vendor_quote" ? (
              <p className="sm:col-span-2 text-xs text-muted-foreground">
                Internal media is never shown on the public catalogue or to buyers.
              </p>
            ) : null}
          </div>

          <FromLibrary
            productId={productId}
            mediaType={type}
            disabled={uploading}
            onPicked={(file) => upload([file])}
          />

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={uploading}
              onClick={() => galleryRef.current?.click()}
              className="w-full"
            >
              {uploading ? (
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              ) : (
                <Upload className="h-4 w-4 mr-2" />
              )}
              Gallery
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={uploading}
              onClick={() => cameraRef.current?.click()}
              className="w-full"
            >
              <Camera className="h-4 w-4 mr-2" /> Camera
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={uploading}
              onClick={() => videoRef.current?.click()}
              className="w-full"
            >
              <Video className="h-4 w-4 mr-2" /> Video
            </Button>
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <Input
              aria-label="Media URL"
              value={urlInput}
              disabled={uploading}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="Paste image URL (advanced)"
            />
            <Button
              type="button"
              variant="outline"
              onClick={addFromUrl}
              disabled={!urlInput.trim() || uploading}
            >
              <Link2 className="h-4 w-4 mr-2" /> Add URL
            </Button>
          </div>
        </div>
      )}

      <input
        ref={galleryRef}
        type="file"
        accept="image/*"
        multiple={!(heroOnly || testingMode)}
        hidden
        onChange={(e) => {
          if (heroOnly || testingMode) {
            void uploadToSlot(e.target.files, "hero_image");
          } else {
            void upload(e.target.files);
          }
          if (galleryRef.current) galleryRef.current.value = "";
        }}
      />
      <input
        ref={cameraRef}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        onChange={(e) => {
          if (heroOnly || testingMode) {
            void uploadToSlot(e.target.files, "hero_image");
          } else {
            void upload(e.target.files);
          }
          if (cameraRef.current) cameraRef.current.value = "";
        }}
      />
      <input
        ref={videoRef}
        type="file"
        accept="video/*"
        hidden
        onChange={(e) => {
          void upload(e.target.files, true);
          if (videoRef.current) videoRef.current.value = "";
        }}
      />

      {(heroOnly || testingMode) && canMutate && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={uploading}
            onClick={() => galleryRef.current?.click()}
            className="w-full"
          >
            <Upload className="h-4 w-4 mr-2" /> From gallery
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={uploading}
            onClick={() => cameraRef.current?.click()}
            className="w-full"
          >
            <Camera className="h-4 w-4 mr-2" /> Take photo
          </Button>
          <FromLibrary
            className="w-full sm:col-span-2"
            productId={productId}
            mediaType="hero_image"
            disabled={uploading}
            onPicked={(file) => uploadToSlot([file], "hero_image")}
          />
        </div>
      )}

      {!heroOnly && !testingMode && media.length === 0 ? (
        <div className="text-sm text-muted-foreground border border-dashed rounded-lg py-8 text-center">
          No media yet. Upload a product photo to get started.
        </div>
      ) : !heroOnly && !testingMode ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {media.map((m) => {
            const isHero = m.file_url === currentHero;
            const pdf =
              isPdfPage(m.file_url) ||
              m.type === "source_pdf_page" ||
              m.status === "reference_only";
            return (
              <div key={m.id} className="relative group rounded-lg overflow-hidden border bg-muted">
                <div className="aspect-square relative bg-muted">
                  {m.type === "video" ? (
                    <MediaPreviewVideo url={m.file_url} className="w-full h-full object-cover" />
                  ) : (
                    <MediaPreviewImage
                      url={m.file_url}
                      alt={m.alt_text || ""}
                      className={`w-full h-full object-cover ${pdf && !isHero ? "opacity-70" : ""}`}
                    />
                  )}
                </div>
                <div className="absolute top-1 left-1 right-1 flex flex-wrap gap-1">
                  <span className="text-xs bg-background/90 px-1.5 py-0.5 rounded">
                    {mediaTypeLabel(m.type)}
                  </span>
                  {isHero && (
                    <Badge variant="default" className="text-xs h-5 px-1.5">
                      <Star className="h-2.5 w-2.5 mr-0.5" />
                      Hero
                    </Badge>
                  )}
                  {pdf && (
                    <span className="text-xs bg-warning/90 text-warning-foreground px-1.5 py-0.5 rounded">
                      PDF page
                    </span>
                  )}
                </div>
                {canMutate && (
                  <div className="absolute bottom-1 right-1 flex gap-1 opacity-100 sm:opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition">
                    {m.type !== "video" && !isHero && (
                      <button
                        type="button"
                        disabled={uploading}
                        onClick={() => setAsHero(m)}
                        className="bg-background/90 hover:bg-background rounded p-1.5 disabled:opacity-50"
                        title="Set as hero"
                        aria-label="Set as hero"
                      >
                        <Star className="h-3.5 w-3.5" />
                      </button>
                    )}
                    {isHero && (
                      <button
                        type="button"
                        disabled={uploading}
                        onClick={removeAsHero}
                        className="bg-background/90 hover:bg-background rounded p-1.5 disabled:opacity-50"
                        title="Remove as hero"
                        aria-label="Remove hero designation"
                      >
                        <StarOff className="h-3.5 w-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={uploading}
                      onClick={() => remove(m)}
                      className="bg-background/90 hover:bg-destructive hover:text-destructive-foreground rounded p-1.5 disabled:opacity-50"
                      title="Delete"
                      aria-label="Delete media"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
                {m.id && (
                  <MediaAudienceSelector
                    mediaId={m.id}
                    value={(m as { audience?: unknown }).audience}
                    canEdit={writeMode === "direct"}
                    onChanged={(audience) => {
                      setMedia((prev) =>
                        prev.map((row) => (row.id === m.id ? { ...row, audience } : row)),
                      );
                    }}
                  />
                )}
              </div>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
