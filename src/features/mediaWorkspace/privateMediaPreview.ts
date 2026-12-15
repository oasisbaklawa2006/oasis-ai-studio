import { supabase } from "@/integrations/supabase/client";
import { AI_STUDIO_MEDIA_STAGING_BUCKET } from "@/lib/productImage";
import { isStagedPromotionCandidate } from "./mediaPromotion";

export const PRIVATE_PREVIEW_TTL_SECONDS = 60;

type PreflightRpc = (
  name: "catalogue_media_promotion_preflight_v1",
  args: { p_draft_id: string },
) => Promise<{ data: unknown; error: unknown }>;

const preflight = supabase.rpc.bind(supabase) as unknown as PreflightRpc;

/** Read-only Core preflight proves reviewer authority, exact product folder and staged owner.
 * A short-lived URL is used only for the current preview, never written into a draft or master. */
export async function createPrivateMediaPreview(
  draftId: string,
  payload: Record<string, unknown>,
): Promise<string> {
  if (!isStagedPromotionCandidate(payload)) {
    throw new Error("This draft is not a valid private media submission.");
  }
  const expectedPath = payload.storage_path || payload.storagePath;
  const { data, error } = await preflight("catalogue_media_promotion_preflight_v1", {
    p_draft_id: draftId,
  });
  const plan = data as { product_id?: unknown; staging_path?: unknown } | null;
  if (
    error ||
    !plan ||
    typeof plan.product_id !== "string" ||
    plan.product_id.toLowerCase() !== String(payload.product_id).toLowerCase() ||
    typeof plan.staging_path !== "string" ||
    plan.staging_path !== expectedPath
  ) {
    throw new Error("Core could not verify the staged file. Refresh the submission before review.");
  }
  const result = await supabase.storage
    .from(AI_STUDIO_MEDIA_STAGING_BUCKET)
    .createSignedUrl(plan.staging_path, PRIVATE_PREVIEW_TTL_SECONDS);
  if (result.error || !result.data?.signedUrl) {
    throw new Error("Private preview unavailable. Refresh or contact an administrator.");
  }
  return result.data.signedUrl;
}
