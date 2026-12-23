import type { SupabaseClient } from "@supabase/supabase-js";
import type { ExtendedDatabase } from "@/integrations/supabase/types.extensions";

/**
 * Alias ids that already have a removal request waiting for review. Core shows reviewers every
 * draft and other staff only their own. A failed read returns no ids: a repeat request is
 * harmless, so it must not hide the aliases themselves.
 */
export async function loadPendingAliasRemovals(
  client: unknown,
  aliasIds: string[],
): Promise<ReadonlySet<string>> {
  if (!aliasIds.length) return new Set();
  try {
    const { data } = await (client as SupabaseClient<ExtendedDatabase>)
      .from("catalogue_alias_drafts")
      .select("target_record_id")
      .eq("operation", "delete_request")
      .eq("status", "pending_approval")
      .in("target_record_id", aliasIds);
    return new Set((data ?? []).flatMap((row) => row.target_record_id ?? []));
  } catch {
    return new Set();
  }
}
