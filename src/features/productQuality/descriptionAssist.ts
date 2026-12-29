import { generateCatalogueContentDraft } from "@/features/catalogueAiStudio/catalogueAiGateway";
import type { ProductQualityQueueRow } from "@/features/productQuality/productQualityQueue";
import { storedValue } from "@/features/productQuality/qualityEdits";

/** The AI copy service allows five calls a minute for each person. */
export const AI_DRAFT_SPACING_MS = 13_000;

export type DescriptionDraft =
  | { ok: true; description: string; shortDescription: string }
  | { ok: false; reason: string };

/** Only facts stored on the product are sent; nothing is guessed. */
export function descriptionFacts(row: ProductQualityQueueRow) {
  const text = (column: string) => String(storedValue(row.stored, column) ?? "").trim() || null;
  const shelfLife = Number(storedValue(row.stored, "shelf_life_days"));
  return {
    productName: row.productName,
    category: text("category"),
    subcategory: text("subcategory") ?? text("sub_category"),
    packSize: text("pack_size"),
    storageInstructions: text("storage_instructions"),
    shelfLifeDays: shelfLife > 0 ? shelfLife : null,
  };
}

export async function draftDescription(row: ProductQualityQueueRow): Promise<DescriptionDraft> {
  const result = await generateCatalogueContentDraft(descriptionFacts(row), "Informational");
  if (result.ok === false) return { ok: false, reason: result.reason };
  return {
    ok: true,
    description: result.content.long_description,
    shortDescription: result.content.short_description,
  };
}
