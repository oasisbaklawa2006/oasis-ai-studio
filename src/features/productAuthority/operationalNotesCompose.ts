import {
  alignPaVisualSopEnvelope,
  PA_VISUAL_SOP_MARKER,
  type PaVisualSopPayload,
  parsePaVisualSopPayload,
  splitPaVisualSopFromNotes,
} from "@/features/paVisualSop/paVisualSopBridge";
import {
  type ClassificationReviewGroup,
  composeNotesWithPending,
  splitPendingFromNotes,
} from "./pendingClassification";

export type OperationalNotesEmbeds = {
  notes: string;
  classification_review: ClassificationReviewGroup;
  pa_visual_sop: PaVisualSopPayload | null;
};

/** Split human notes from governed embed markers (classification review + P&A visual SOP). */
export function splitOperationalNotesEmbeds(notes: unknown): OperationalNotesEmbeds {
  const withoutPa = splitPaVisualSopFromNotes(notes);
  const withoutClassification = splitPendingFromNotes(withoutPa.notes);
  return {
    notes: withoutClassification.notes,
    classification_review: withoutClassification.review,
    pa_visual_sop: withoutPa.paVisualSop,
  };
}

export function composeOperationalNotesEmbeds(input: {
  notes: unknown;
  classification_review: unknown;
  pa_visual_sop: unknown;
  sop_identity?: { sku: unknown; product_id: unknown };
}): string | null {
  const withClassification =
    composeNotesWithPending(input.notes, input.classification_review) ?? "";
  const withoutPa = splitPaVisualSopFromNotes(withClassification).notes;
  const sop = input.sop_identity
    ? alignPaVisualSopEnvelope(input.pa_visual_sop, input.sop_identity)
    : parsePaVisualSopPayload(input.pa_visual_sop);
  const hasSop = sop.slots.some((slot) => slot.image_url);
  const parts = [withoutPa.trim()];
  if (hasSop) {
    parts.push(`${PA_VISUAL_SOP_MARKER}${JSON.stringify(sop)}]]`);
  }
  const out = parts.filter(Boolean).join("\n\n");
  return out || null;
}
