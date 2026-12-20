import { describe, expect, it } from "vitest";
import {
  buildPaVisualSopCentralExport,
  PA_VISUAL_SOP_SLOT_KEYS,
  parsePaVisualSopPayload,
  splitPaVisualSopFromNotes,
} from "./paVisualSopBridge";

describe("P&A visual SOP bridge", () => {
  it("round-trips through operational_notes marker", () => {
    const payload = parsePaVisualSopPayload({
      schema: "pa_visual_sop_v1",
      sku: "OAS-TEST-001",
      product_id: "pid-1",
      slots: PA_VISUAL_SOP_SLOT_KEYS.map((key, index) => ({
        key,
        image_url: index === 0 ? "https://cdn.example.test/empty.jpg" : null,
      })),
    });
    const embedded = `Notes here\n\n[[pa-visual-sop-v1:${JSON.stringify(payload)}]]`;
    const split = splitPaVisualSopFromNotes(embedded);
    expect(split.notes).toBe("Notes here");
    expect(split.paVisualSop?.slots[0]?.image_url).toContain("empty.jpg");
  });

  it("exports bilingual labels for Central TV surfaces", () => {
    const exportPayload = buildPaVisualSopCentralExport(
      parsePaVisualSopPayload({
        schema: "pa_visual_sop_v1",
        sku: "SKU-1",
        product_id: null,
        slots: [{ key: "master_carton", image_url: "https://x.test/mc.jpg" }],
      }),
    );
    expect(exportPayload.stages).toHaveLength(PA_VISUAL_SOP_SLOT_KEYS.length);
    const mc = exportPayload.stages.find((s) => s.key === "master_carton");
    expect(mc?.label_en).toBe("Master carton");
    expect(mc?.label_hi).toContain("मास्टर");
  });
});
