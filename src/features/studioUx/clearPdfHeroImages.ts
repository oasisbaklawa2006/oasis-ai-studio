import { supabase } from "@/integrations/supabase/client";
import { writeFailure } from "@/lib/verifiedWrite";

/** Clears PDF-page screenshots used as hero photos, and counts only what Core really changed. */
export async function clearPdfHeroImages(): Promise<{ cleared: number; found: number }> {
  const read = await supabase
    .from("products")
    .select("id, hero_image_url")
    .ilike("hero_image_url", "%/_pdf_pages/%");
  if (read.error) throw new Error(read.error.message);
  const products = read.data ?? [];
  if (!products.length) return { cleared: 0, found: 0 };
  const urls = products.map((p) => p.hero_image_url).filter(Boolean) as string[];

  const media = await supabase
    .from("product_media")
    .update({ type: "source_pdf_page", status: "reference_only" })
    .in("file_url", urls)
    .select("id");
  // A hero need not have a media row, so only a refusal stops the clean-up here.
  if (media.error) throw new Error(media.error.message);

  const heroes = await supabase
    .from("products")
    .update({ hero_image_url: null })
    .in(
      "id",
      products.map((p) => p.id),
    )
    .select("id");
  const failure = writeFailure(heroes);
  if (failure) throw new Error(failure);
  return { cleared: heroes.data?.length ?? 0, found: products.length };
}
