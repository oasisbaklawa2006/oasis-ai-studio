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
const STAGING_PATH = /^products\/[^/\\]+\/submissions\/[^/\\]+$/;

const text = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);

/**
 * Client-side preselection only (it decides which button path to use); Core re-verifies owner, folder and provenance.
 * A candidate is a staged object at the governed layout, for a known product, with no pre-existing durable URL.
 */
export function isStagedPromotionCandidate(
  payload: Record<string, unknown> | null | undefined,
): boolean {
  if (!payload) return false;
  const path = text(payload.storage_path) ?? text(payload.storagePath);
  if (!path || !STAGING_PATH.test(path) || path.split("/").includes("..")) return false;
  const productId = text(payload.product_id);
  if (!productId || !UUID.test(productId)) return false;
  if (text(payload.file_url) ?? text(payload.fileUrl)) return false;
  const bucket = text(payload.bucket_id) ?? text(payload.storage_bucket);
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
    reviewer_required: "Catalogue reviewer permission required",
    unauthorized: "Your session could not be verified. Sign in again.",
    draft_not_found: "This media draft no longer exists. Refresh submissions.",
  }),
);

// A Map lookup: a response-supplied code such as "constructor" or "__proto__" must never resolve to an inherited property.
const messageFor = (code: unknown): string =>
  (typeof code === "string" ? MESSAGES.get(code) : undefined) ??
  "Promotion could not be confirmed. Refresh submissions before retrying.";

/** Interpret a response body from catalogue-media-promote. Only an explicit ok:true is success. */
export function interpretPromotionBody(body: unknown): PromotionOutcome {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, message: messageFor(null) };
  }
  const row = body as Record<string, unknown>;
  if (row.ok === true) return { ok: true, message: "Approved" };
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

export async function promoteMediaSubmission(draftId: string): Promise<PromotionOutcome> {
  if (!isMediaPromotionEnabled()) {
    return { ok: false, message: "Staged media promotion is not enabled." };
  }
  if (!UUID.test(draftId)) return { ok: false, message: messageFor("draft_not_found") };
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
    return interpretPromotionBody(data);
  } catch {
    return {
      ok: false,
      message: "Promotion could not be confirmed. Refresh submissions before retrying.",
    };
  }
}
