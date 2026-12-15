import { supabase } from "@/integrations/supabase/client";

/**
 * Governed promotion of reviewed private media: product-media-staging -> product-media, then approval, performed by the
 * Core Edge Function `catalogue-media-promote` (Core #643). The function claims the draft in the database, copies the bytes with
 * service credentials, and approves as the calling reviewer. This client NEVER copies bytes, deletes objects or decides provenance.
 *
 * Fail-closed rollout: the path is OFF unless VITE_MEDIA_PROMOTION_ENABLED === "true". Set it only after the function has been
 * released to production through its protected workflow; until then staged media approval stays blocked exactly as before.
 */
export function isMediaPromotionEnabled(
  env: Record<string, unknown> = import.meta.env as Record<string, unknown>,
): boolean {
  return env.VITE_MEDIA_PROMOTION_ENABLED === "true";
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STAGING_PATH = /^products\/([^/\\]+)\/submissions\/([^/\\]+)$/;

const text = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);

function hasControlCharacter(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) return true;
  }
  return false;
}

/** The first non-empty value of two spellings of one field, or `conflict` when both are present and disagree. */
function reconcile(a: unknown, b: unknown): string | null | "conflict" {
  const left = text(a);
  const right = text(b);
  if (left !== null && right !== null && left.toLowerCase() !== right.toLowerCase()) {
    return "conflict";
  }
  return left ?? right;
}

/**
 * Two spellings of the storage path. Object keys are case-sensitive, so they must match exactly, and the RAW values are
 * checked first: padding or a control character is never trimmed away into a path that Core would read differently.
 */
function reconcilePath(a: unknown, b: unknown): string | null | "conflict" {
  for (const raw of [a, b]) {
    if (typeof raw === "string" && (raw !== raw.trim() || hasControlCharacter(raw))) {
      return "conflict";
    }
  }
  const left = text(a);
  const right = text(b);
  if (left !== null && right !== null && left !== right) return "conflict";
  return left ?? right;
}

/**
 * Client-side preselection only (it decides which button path to use); Core re-verifies owner, folder and provenance.
 * A candidate is a staged object at the governed layout, for a known product, with no pre-existing durable URL.
 */
export function isStagedPromotionCandidate(
  payload: Record<string, unknown> | null | undefined,
): boolean {
  if (!payload) return false;
  const path = reconcilePath(payload.storage_path, payload.storagePath);
  if (path === null || path === "conflict") return false;
  const match = STAGING_PATH.exec(path);
  if (!match || path.split("/").some((segment) => segment === ".." || segment === ".")) {
    return false;
  }
  const productId = text(payload.product_id);
  if (!productId || !UUID.test(productId)) return false;
  // Core accepts the product id OR its SKU as the staged folder, and both uploaders write sku || id. The client cannot
  // know the SKU, so a non-UUID folder is left to Core; a UUID-shaped folder must be this product's own id.
  const folder = match[1];
  if (UUID.test(folder) && folder.toLowerCase() !== productId.toLowerCase()) return false;
  if (text(payload.file_url) ?? text(payload.fileUrl)) return false;
  const bucket = reconcile(payload.bucket_id, payload.storage_bucket);
  if (bucket === "conflict") return false;
  return bucket === null || bucket.toLowerCase() === "product-media-staging";
}

export type PromotionOutcome = { ok: boolean; message: string };

const MESSAGES: ReadonlyMap<string, string> = new Map(
  Object.entries({
    promotion_in_progress:
      "Another promotion of this media is in progress. Refresh before retrying.",
    cleanup_pending_operator_review:
      "A previous promotion attempt left a cleanup pending. An operator must clear it before this media can be retried.",
    provenance_refused:
      "Core refused this media: it does not match its staged owner, folder or product.",
    not_promotable: "This media draft cannot be promoted from private staging.",
    approval_failed:
      "Approval was refused after the copy. Nothing was published; refresh before retrying.",
    approval_failed_cleanup_pending:
      "Approval failed and cleanup is pending. Do not retry; ask an operator to review the promotion claim.",
    approval_outcome_unknown:
      "Approval could not be confirmed. Refresh submissions and check the draft's status before retrying.",
    copy_failed: "The staged file could not be copied. Nothing was approved; try again.",
    copy_failed_cleanup_incomplete:
      "The copy failed and cleanup is incomplete. Do not retry; ask an operator to review the promotion claim.",
    copy_outcome_unknown:
      "The file copy could not be confirmed. Do not retry; ask an operator to review the promotion claim.",
    copy_confirmation_unknown:
      "The copy finished but could not be recorded. Do not retry; ask an operator to review the promotion claim.",
    origin_not_allowed:
      "This Studio origin is not authorised to promote media. Ask an administrator to configure it.",
    claim_outcome_unknown:
      "The promotion claim could not be confirmed. Do not retry; ask an operator to review the claim.",
    copy_start_unconfirmed:
      "The start of the file copy could not be confirmed. Do not retry; ask an operator to review the claim.",
    promotion_origin_not_configured:
      "Media promotion is not configured for this Studio origin. Ask an administrator to configure it.",
    draft_id_required:
      "The media draft identifier is missing. Refresh submissions and select the draft again.",
    reviewer_required: "Catalogue reviewer permission required",
    unauthorized: "Your session could not be verified. Sign in again.",
    draft_not_found: "This media draft no longer exists. Refresh submissions.",
  }),
);

// A Map lookup: a response-supplied code such as "constructor" or "__proto__" must never resolve to an inherited property.
const messageFor = (code: unknown): string =>
  (typeof code === "string" ? MESSAGES.get(code) : undefined) ??
  "Promotion could not be confirmed. Refresh submissions before retrying.";

const UNCONFIRMED = messageFor(null);

/** A promoted object path is only ever relative and traversal-free; anything else is never reported as promoted. */
function isSafePromotedPath(value: unknown): boolean {
  if (typeof value !== "string" || !value.trim() || value !== value.trim()) return false;
  if (hasControlCharacter(value) || value.includes("\\") || value.includes("://")) return false;
  if (value.startsWith("/")) return false;
  return !value.split("/").some((segment) => segment === ".." || segment === "." || segment === "");
}

const PROMOTED_EXTENSIONS: ReadonlySet<string> = new Set([
  "jpg",
  "jpeg",
  "png",
  "webp",
  "gif",
  "avif",
  "mp4",
  "webm",
  "pdf",
]);

/**
 * Core v1 names promoted objects products/<product_id>/promoted/<draft_id>/<claim_token>.<ext>.
 * Legacy draft-only filenames remain supported. With the requested draft id known, a
 * promoted_path for any other draft (a stale or crossed response) or any other layout is never reported as promoted.
 */
function isPromotedPathFor(value: unknown, expectedDraftId?: string): boolean {
  if (!isSafePromotedPath(value)) return false;
  if (expectedDraftId === undefined) return true;
  // Parse exact segments instead of matching overlapping variable-width regex groups.
  const parts = (value as string).split("/");
  if (parts.length !== 4 && parts.length !== 5) return false;
  const [root, productId, kind, draftSegment] = parts;
  if (root.toLowerCase() !== "products" || kind.toLowerCase() !== "promoted") return false;
  const perAttempt = parts.length === 5;
  const filename = perAttempt ? parts[4] : draftSegment;
  const dot = filename.lastIndexOf(".");
  if (dot <= 0) return false;
  const stem = filename.slice(0, dot);
  const extension = filename.slice(dot + 1).toLowerCase();
  const draftId = perAttempt ? draftSegment : stem;
  if (perAttempt && !/^[a-z0-9_-]{1,128}$/i.test(stem)) return false;
  return (
    UUID.test(productId) &&
    UUID.test(draftId) &&
    draftId.toLowerCase() === expectedDraftId.toLowerCase() &&
    PROMOTED_EXTENSIONS.has(extension)
  );
}

/**
 * An explicit ok:true is necessary but not sufficient. The body must not contradict itself and must not describe a
 * different draft or an unsafe object; anything inconsistent is reported as unconfirmed, never as promoted.
 */
function isConsistentSuccess(row: Record<string, unknown>, expectedDraftId?: string): boolean {
  if (row.error !== undefined && row.error !== null) return false;
  if (row.draft_id !== undefined) {
    if (typeof row.draft_id !== "string" || !UUID.test(row.draft_id)) return false;
    if (
      expectedDraftId !== undefined &&
      row.draft_id.toLowerCase() !== expectedDraftId.toLowerCase()
    ) {
      return false;
    }
  }
  if (row.already_approved !== undefined && typeof row.already_approved !== "boolean") return false;
  if (row.reconciled !== undefined && typeof row.reconciled !== "boolean") return false;
  if (row.promoted_path !== undefined && !isPromotedPathFor(row.promoted_path, expectedDraftId)) {
    return false;
  }
  return true;
}

/**
 * Interpret a response body from catalogue-media-promote. Only an explicit, self-consistent ok:true is success.
 * Pass the requested draft id so a body that names another draft is never accepted for this one.
 */
export function interpretPromotionBody(body: unknown, expectedDraftId?: string): PromotionOutcome {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, message: UNCONFIRMED };
  }
  const row = body as Record<string, unknown>;
  if (row.ok === true) {
    return isConsistentSuccess(row, expectedDraftId)
      ? { ok: true, message: "Approved" }
      : { ok: false, message: UNCONFIRMED };
  }
  return { ok: false, message: messageFor(row.error) };
}

type InvokeError = { context?: unknown } | null;

function bodyOf(error: InvokeError): Promise<unknown> {
  const ctx = error?.context as { json?: () => Promise<unknown> } | undefined;
  if (typeof ctx?.json !== "function") return Promise.resolve(null);
  // Every rejection (unreadable or non-JSON body) resolves to null; the caller then reports an unconfirmed outcome.
  return Promise.resolve()
    .then(() => ctx.json?.())
    .catch(() => null);
}

// One request per draft at a time: a repeat call while one is pending joins it, so a second click or a
// re-render can never issue a second promotion or report one draft's outcome for another.
const inFlight = new Map<string, Promise<PromotionOutcome>>();

async function requestPromotion(draftId: string): Promise<PromotionOutcome> {
  try {
    const { data, error } = await supabase.functions.invoke("catalogue-media-promote", {
      body: { draft_id: draftId },
    });
    if (error) {
      const body = await bodyOf(error as InvokeError);
      const code =
        body && typeof body === "object" ? (body as Record<string, unknown>).error : null;
      return { ok: false, message: messageFor(code) };
    }
    return interpretPromotionBody(data, draftId);
  } catch {
    return { ok: false, message: UNCONFIRMED };
  }
}

export function promoteMediaSubmission(draftId: string): Promise<PromotionOutcome> {
  if (!isMediaPromotionEnabled()) {
    return Promise.resolve({ ok: false, message: "Staged media promotion is not enabled." });
  }
  if (typeof draftId !== "string" || !UUID.test(draftId)) {
    return Promise.resolve({ ok: false, message: messageFor("draft_not_found") });
  }
  const key = draftId.toLowerCase();
  const pending = inFlight.get(key);
  if (pending) return pending;
  const run = requestPromotion(draftId).finally(() => {
    inFlight.delete(key);
  });
  inFlight.set(key, run);
  return run;
}
