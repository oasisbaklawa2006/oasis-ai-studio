import type { SupabaseClient } from "@supabase/supabase-js";
import { validateReviewResult } from "@/features/approvals/reviewResult";
import { supabase } from "@/integrations/supabase/client";
import type { CatalogueDraftRow, ExtendedDatabase } from "@/integrations/supabase/types.extensions";
import {
  isMediaPromotionEnabled,
  isStagedPromotionCandidate,
  promoteMediaSubmission,
} from "./mediaPromotion";

export type MediaSubmissionStatus = "pending_approval" | "approved" | "rejected";

/** Row shape for media review desk — extends catalogue draft contract with optional join fields. */
export type MediaSubmissionRow = CatalogueDraftRow & {
  submitter_name?: string | null;
  submitter_email?: string | null;
  rejection_reason?: string | null;
  rejected_at?: string | null;
};

const draftDb = supabase as unknown as SupabaseClient<ExtendedDatabase>;

const MEDIA_SUBMISSIONS_TABLE = "catalogue_media_submissions" as const;

export async function fetchMediaSubmissions(
  statuses: MediaSubmissionStatus[],
): Promise<MediaSubmissionRow[]> {
  const { data, error } = await draftDb
    .from(MEDIA_SUBMISSIONS_TABLE)
    .select("*")
    .in("status", statuses)
    .order("submitted_at", { ascending: false });

  if (error) throw new Error(error.message);
  return (data ?? []) as MediaSubmissionRow[];
}

/** Product names for the submissions' own product ids. Display only: a failed read leaves the id. */
export async function fetchSubmissionProductNames(
  rows: Array<{ payload?: Record<string, unknown> | null }>,
): Promise<Map<string, string>> {
  const ids = [
    ...new Set(rows.map((row) => row.payload?.product_id).filter((id) => typeof id === "string")),
  ] as string[];
  const names = new Map<string, string>();
  for (let from = 0; from < ids.length; from += 100) {
    const { data } = await supabase
      .from("products")
      .select("id, name, product_name")
      .in("id", ids.slice(from, from + 100));
    for (const row of (data ?? []) as Array<
      Record<"id" | "name" | "product_name", string | null>
    >) {
      const name = row.product_name || row.name;
      if (row.id && name) names.set(row.id, name);
    }
  }
  return names;
}

export async function approveMediaSubmission(
  submissionId: string,
  payload?: Record<string, unknown> | null,
): Promise<{ ok: boolean; message: string }> {
  // Staged private media is promoted by Core's governed function (bytes + approval in one claim-guarded flow); the plain
  // approval RPC would approve a draft whose bytes were never promoted.
  if (isMediaPromotionEnabled() && isStagedPromotionCandidate(payload)) {
    return promoteMediaSubmission(submissionId);
  }
  try {
    const { data, error } = await draftDb.rpc("approve_catalogue_media_submission", {
      draft_id: submissionId,
    });
    if (error) {
      return { ok: false, message: error.message };
    }
    return validateReviewResult(data, {
      action: "approved",
      draftId: submissionId,
      draftTable: MEDIA_SUBMISSIONS_TABLE,
    });
  } catch {
    return {
      ok: false,
      message: "Approval could not be confirmed. Refresh submissions before retrying.",
    };
  }
}

export async function rejectMediaSubmission(
  submissionId: string,
  reason: string,
): Promise<{ ok: boolean; message: string }> {
  const trimmed = reason.trim();
  if (!trimmed) {
    return { ok: false, message: "Rejection reason is required" };
  }
  try {
    const { data, error } = await draftDb.rpc("reject_catalogue_media_submission", {
      draft_id: submissionId,
      reason: trimmed,
    });
    if (error) {
      return { ok: false, message: error.message };
    }
    return validateReviewResult(data, {
      action: "rejected",
      draftId: submissionId,
      draftTable: MEDIA_SUBMISSIONS_TABLE,
    });
  } catch {
    return {
      ok: false,
      message: "Rejection could not be confirmed. Refresh submissions before retrying.",
    };
  }
}
