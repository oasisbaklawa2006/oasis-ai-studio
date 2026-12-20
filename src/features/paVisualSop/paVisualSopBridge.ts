/**
 * P&A Visual SOP bridge — serialises governed reference slots on each SKU so
 * Oasis-Baklawa-Central P&A TV / handheld surfaces can render stage imagery and
 * bilingual step labels without a Core migration (embedded in operational_notes).
 */
export const PA_VISUAL_SOP_MARKER = "[[pa-visual-sop-v1:";

export const PA_VISUAL_SOP_SLOT_KEYS = [
  "empty_box",
  "arrangement",
  "finished_unit",
  "customisation_artwork",
  "label_placement",
  "master_carton",
] as const;

export type PaVisualSopSlotKey = (typeof PA_VISUAL_SOP_SLOT_KEYS)[number];

export type PaVisualSopSlot = {
  key: PaVisualSopSlotKey;
  image_url: string | null;
};

export type PaVisualSopPayload = {
  schema: "pa_visual_sop_v1";
  sku: string | null;
  product_id: string | null;
  slots: PaVisualSopSlot[];
};

const PA_VISUAL_SOP_SLOT_LABELS_BY_KEY: Record<PaVisualSopSlotKey, { en: string; hi: string }> = {
  empty_box: { en: "Empty box", hi: "खाली डिब्बा" },
  arrangement: { en: "Arrangement", hi: "व्यवस्था" },
  finished_unit: { en: "Finished unit", hi: "तैयार यूनिट" },
  customisation_artwork: { en: "Customisation artwork", hi: "कस्टम आर्टवर्क" },
  label_placement: { en: "Label placement", hi: "लेबल की जगह" },
  master_carton: { en: "Master carton", hi: "मास्टर कार्टन" },
};

/** Fixed-key label lookup (avoids dynamic object indexing in UI). */
export function paVisualSopSlotLabels(key: PaVisualSopSlotKey): { en: string; hi: string } {
  switch (key) {
    case "empty_box":
      return PA_VISUAL_SOP_SLOT_LABELS_BY_KEY.empty_box;
    case "arrangement":
      return PA_VISUAL_SOP_SLOT_LABELS_BY_KEY.arrangement;
    case "finished_unit":
      return PA_VISUAL_SOP_SLOT_LABELS_BY_KEY.finished_unit;
    case "customisation_artwork":
      return PA_VISUAL_SOP_SLOT_LABELS_BY_KEY.customisation_artwork;
    case "label_placement":
      return PA_VISUAL_SOP_SLOT_LABELS_BY_KEY.label_placement;
    case "master_carton":
      return PA_VISUAL_SOP_SLOT_LABELS_BY_KEY.master_carton;
  }
}

function emptyPayload(): PaVisualSopPayload {
  return {
    schema: "pa_visual_sop_v1",
    sku: null,
    product_id: null,
    slots: PA_VISUAL_SOP_SLOT_KEYS.map((key) => ({ key, image_url: null })),
  };
}

export function parsePaVisualSopPayload(raw: unknown): PaVisualSopPayload {
  const base = emptyPayload();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return base;
  const item = raw as Record<string, unknown>;
  const slotsRaw = Array.isArray(item.slots) ? item.slots : [];
  const byKey = new Map<PaVisualSopSlotKey, string | null>();
  for (const entry of slotsRaw) {
    if (!entry || typeof entry !== "object") continue;
    const key = (entry as { key?: unknown }).key;
    if (typeof key !== "string" || !(PA_VISUAL_SOP_SLOT_KEYS as readonly string[]).includes(key)) {
      continue;
    }
    const url = (entry as { image_url?: unknown }).image_url;
    byKey.set(key as PaVisualSopSlotKey, typeof url === "string" && url.trim() ? url.trim() : null);
  }
  return {
    schema: "pa_visual_sop_v1",
    sku: typeof item.sku === "string" ? item.sku : null,
    product_id: typeof item.product_id === "string" ? item.product_id : null,
    slots: PA_VISUAL_SOP_SLOT_KEYS.map((key) => ({
      key,
      image_url: byKey.get(key) ?? null,
    })),
  };
}

/** Locate closing `]]` only after a complete JSON value (URLs may contain `]]`). */
function findPaVisualSopMarkerClose(text: string, jsonStart: number): number | null {
  let searchFrom = jsonStart;
  while (searchFrom < text.length) {
    const closeIdx = text.indexOf("]]", searchFrom);
    if (closeIdx < 0) return null;
    const candidate = text.slice(jsonStart, closeIdx);
    try {
      JSON.parse(candidate);
      return closeIdx;
    } catch {
      searchFrom = closeIdx + 1;
    }
  }
  return null;
}

export function alignPaVisualSopEnvelope(
  sop: unknown,
  identity: { sku: unknown; product_id: unknown },
): PaVisualSopPayload {
  const parsed = parsePaVisualSopPayload(sop);
  const sku = String(identity.sku ?? "").trim() || null;
  const productId =
    typeof identity.product_id === "string" && identity.product_id.trim()
      ? identity.product_id.trim()
      : null;
  return { ...parsed, sku, product_id: productId };
}

export function splitPaVisualSopFromNotes(notes: unknown): {
  notes: string;
  paVisualSop: PaVisualSopPayload | null;
} {
  const text = String(notes ?? "");
  let idx = text.indexOf(PA_VISUAL_SOP_MARKER);
  while (idx >= 0) {
    const jsonStart = idx + PA_VISUAL_SOP_MARKER.length;
    const end = findPaVisualSopMarkerClose(text, jsonStart);
    if (end !== null) {
      const json = text.slice(jsonStart, end);
      try {
        const paVisualSop = parsePaVisualSopPayload(JSON.parse(json));
        const rest = (text.slice(0, idx) + text.slice(end + 2)).trim();
        return { notes: rest, paVisualSop };
      } catch {
        // Preserve this marker and continue looking for a valid one.
      }
    }
    idx = text.indexOf(PA_VISUAL_SOP_MARKER, jsonStart);
  }
  return { notes: text, paVisualSop: null };
}

/** Build Central-facing JSON (stable keys for P&A TV / handheld). */
export function buildPaVisualSopCentralExport(payload: PaVisualSopPayload): {
  schema: string;
  sku: string | null;
  product_id: string | null;
  stages: Array<{
    key: PaVisualSopSlotKey;
    label_en: string;
    label_hi: string;
    image_url: string | null;
  }>;
} {
  return {
    schema: payload.schema,
    sku: payload.sku,
    product_id: payload.product_id,
    stages: payload.slots.map((slot) => ({
      key: slot.key,
      label_en: paVisualSopSlotLabels(slot.key).en,
      label_hi: paVisualSopSlotLabels(slot.key).hi,
      image_url: slot.image_url,
    })),
  };
}
