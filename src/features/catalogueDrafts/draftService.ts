import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import type { ExtendedDatabase } from "@/integrations/supabase/types.extensions";
import { type DraftType, draftTableMap } from "./draftTableMap";

const draftDb = supabase as unknown as SupabaseClient<ExtendedDatabase>;

type SubmitCatalogueDraftInput = {
  draftType: DraftType;
  operation: "create" | "update" | "delete_request";
  payload: Record<string, unknown>;
  targetRecordId?: string | null;
  expectedSubmitterId?: string;
};

type SubmitCatalogueDraftResult = {
  ok: boolean;
  draftId?: string;
  message: string;
  error?: unknown;
};

export async function submitCatalogueDraft({
  draftType,
  operation,
  payload,
  targetRecordId,
  expectedSubmitterId,
}: SubmitCatalogueDraftInput): Promise<SubmitCatalogueDraftResult> {
  const map = draftTableMap[draftType];

  if (!map) {
    return {
      ok: false,
      message: "Unsupported draft type",
    };
  }

  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    return {
      ok: false,
      message: "Not authenticated. Please sign in again.",
      error: userError,
    };
  }

  if (expectedSubmitterId !== undefined && user.id !== expectedSubmitterId) {
    return { ok: false, message: "The signed-in account changed. Reload before submitting." };
  }

  const nowIso = new Date().toISOString();

  const insertRow = {
    source_app: "catalogue_app",
    target_table: map.targetTable || "products",
    target_record_id: targetRecordId ?? null,
    operation,
    payload,
    status: "pending_approval" as const,
    submitted_by: user.id,
    submitted_at: nowIso,
    created_at: nowIso,
    updated_at: nowIso,
  };

  if (import.meta.env.DEV) {
    console.log("[CatalogueDraft] auth user id:", user.id);
    console.log("[CatalogueDraft] insert table:", map.table);
  }

  const { data, error } = await draftDb.from(map.table).insert(insertRow).select("id").single();

  if (error) {
    if (import.meta.env.DEV) {
      console.error("[CatalogueDraft] insert failed:", error);
    }

    return {
      ok: false,
      message: error.message,
      error,
    };
  }

  if (import.meta.env.DEV) {
    console.log("[CatalogueDraft] insert success:", data);
  }

  return {
    ok: true,
    draftId: data?.id,
    message: "Submitted for approval. SKU and final master data will be reviewed by admin.",
  };
}

/** Read through the draft table's existing row policies. */
export async function loadProductDraftPayload(draftId: string) {
  const { data, error } = await draftDb
    .from("catalogue_product_drafts")
    .select("payload")
    .eq("id", draftId)
    .maybeSingle();
  if (error || !data) throw new Error("Product draft is unavailable.");
  return data.payload;
}
