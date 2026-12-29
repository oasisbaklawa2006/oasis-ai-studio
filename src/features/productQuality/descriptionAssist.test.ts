import { beforeEach, describe, expect, it, vi } from "vitest";
import { generateCatalogueContentDraft } from "@/features/catalogueAiStudio/catalogueAiGateway";
import { descriptionFacts, draftDescription } from "@/features/productQuality/descriptionAssist";
import type { ProductQualityQueueRow } from "@/features/productQuality/productQualityQueue";

vi.mock("@/features/catalogueAiStudio/catalogueAiGateway", () => ({
  generateCatalogueContentDraft: vi.fn(),
}));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

const row = (stored: Record<string, unknown>) =>
  ({ productName: "Pistachio Midya", stored }) as unknown as ProductQualityQueueRow;

describe("description drafting", () => {
  beforeEach(() => vi.mocked(generateCatalogueContentDraft).mockReset());

  it("sends only stored facts", () => {
    expect(
      descriptionFacts(row({ category: "Baklawa", sub_category: "Midya", shelf_life_days: 0 })),
    ).toEqual({
      productName: "Pistachio Midya",
      category: "Baklawa",
      subcategory: "Midya",
      packSize: null,
      storageInstructions: null,
      shelfLifeDays: null,
    });
  });

  it("returns the long and short text, or why it failed", async () => {
    vi.mocked(generateCatalogueContentDraft).mockResolvedValueOnce({
      ok: true,
      content: { long_description: "Long", short_description: "Short" },
    } as never);
    expect(await draftDescription(row({}))).toEqual({
      ok: true,
      description: "Long",
      shortDescription: "Short",
    });
    vi.mocked(generateCatalogueContentDraft).mockResolvedValueOnce({ ok: false, reason: "limit" });
    expect(await draftDescription(row({}))).toEqual({ ok: false, reason: "limit" });
  });
});
