import { describe, expect, it } from "vitest";
import {
  composeOperationalNotesEmbeds,
  splitOperationalNotesEmbeds,
} from "./operationalNotesCompose";

describe("operational notes embed composition", () => {
  it("preserves classification review and P&A SOP markers independently", () => {
    const composed = composeOperationalNotesEmbeds({
      notes: "Human ops note",
      classification_review: {
        pending: [
          { field: "storage_type", label: "Ambient+", requested_at: "t", status: "pending_review" },
        ],
      },
      pa_visual_sop: {
        schema: "pa_visual_sop_v1",
        sku: "S1",
        product_id: null,
        slots: [
          { key: "empty_box", image_url: "https://cdn.test/1.jpg" },
          { key: "arrangement", image_url: null },
          { key: "finished_unit", image_url: null },
          { key: "customisation_artwork", image_url: null },
          { key: "label_placement", image_url: null },
          { key: "master_carton", image_url: null },
        ],
      },
    });
    const split = splitOperationalNotesEmbeds(composed);
    expect(split.notes).toBe("Human ops note");
    expect(split.classification_review.pending).toHaveLength(1);
    expect(split.pa_visual_sop?.slots[0]?.image_url).toContain("1.jpg");
  });

  it("rebinds SOP sku/product_id from form identity on serialize", () => {
    const composed = composeOperationalNotesEmbeds({
      notes: "",
      classification_review: { pending: [] },
      pa_visual_sop: {
        schema: "pa_visual_sop_v1",
        sku: "OLD-SKU",
        product_id: "old-id",
        slots: [{ key: "empty_box", image_url: "https://cdn.test/x.jpg" }],
      },
      sop_identity: { sku: "NEW-SKU", product_id: null },
    });
    const split = splitOperationalNotesEmbeds(composed);
    expect(split.pa_visual_sop?.sku).toBe("NEW-SKU");
    expect(split.pa_visual_sop?.product_id).toBeNull();
    expect(split.pa_visual_sop?.slots[0]?.image_url).toContain("x.jpg");
  });
});
