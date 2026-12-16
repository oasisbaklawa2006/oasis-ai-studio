/**
 * Governed pending-review classification metadata.
 *
 * When staff pick "+ Add New" on a field that is backed by a strict database enum/constraint
 * (storage_type, default_store, production_department, …) an arbitrary string would fail a Postgres
 * constraint. Instead the label is stored in a separate `classification_review` group on the
 * product's payload and the real column keeps its last valid value. No Core migration needed.
 */
type PendingClassificationEntry = {
  field: string;
  label: string;
  requested_at: string;
  status: "pending_review";
};

export type ClassificationReviewGroup = {
  pending: PendingClassificationEntry[];
};

/**
 * Columns backed by a Postgres CHECK/enum (verified against Production `products` constraints:
 * products_default_store_check, products_production_department_check, products_storage_type_check)
 * plus `main_department`, which is a routing key. Arbitrary labels must never be written to them.
 */
const STRICT_ENUM_FIELDS: ReadonlySet<string> = new Set([
  "storage_type",
  "default_store",
  "main_department",
  "production_department",
]);

export function isStrictEnumField(field: string): boolean {
  return STRICT_ENUM_FIELDS.has(field);
}

function isPendingEntry(entry: unknown): entry is PendingClassificationEntry {
  if (typeof entry !== "object" || entry === null) return false;
  const candidate = entry as { field?: unknown; label?: unknown };
  return typeof candidate.field === "string" && typeof candidate.label === "string";
}

function readClassificationReview(value: unknown): ClassificationReviewGroup {
  const raw =
    typeof value === "object" && value !== null ? (value as { pending?: unknown }).pending : null;
  return { pending: Array.isArray(raw) ? raw.filter(isPendingEntry) : [] };
}

export function addPendingClassification(
  current: unknown,
  field: string,
  label: string,
  now: () => string = () => new Date().toISOString(),
): ClassificationReviewGroup {
  const group = readClassificationReview(current);
  const clean = label.trim();
  if (!clean) return group;
  const exists = group.pending.some(
    (e) => e.field === field && e.label.toLowerCase() === clean.toLowerCase(),
  );
  if (exists) return group;
  return {
    pending: [
      ...group.pending,
      { field, label: clean, requested_at: now(), status: "pending_review" },
    ],
  };
}

export function pendingLabelsFor(current: unknown, field: string): string[] {
  return readClassificationReview(current)
    .pending.filter((e) => e.field === field)
    .map((e) => e.label);
}

const MARKER = "[[classification-review:";

/** Split operational notes into the human text and the governed pending-review group. */
export function splitPendingFromNotes(notes: unknown): {
  notes: string;
  review: ClassificationReviewGroup;
} {
  const text = String(notes ?? "");
  const idx = text.indexOf(MARKER);
  if (idx < 0) return { notes: text, review: { pending: [] } };
  const end = text.indexOf("]]", idx);
  const json = end > idx ? text.slice(idx + MARKER.length, end) : "";
  let review: ClassificationReviewGroup = { pending: [] };
  try {
    review = readClassificationReview(JSON.parse(json));
  } catch {
    review = { pending: [] };
  }
  const rest = (text.slice(0, idx) + (end > idx ? text.slice(end + 2) : "")).trim();
  return { notes: rest, review };
}

/** Compose notes + pending group for the `operational_notes` column (no schema change). */
export function composeNotesWithPending(notes: unknown, review: unknown): string | null {
  const base = splitPendingFromNotes(notes).notes.trim();
  const group = readClassificationReview(review);
  const parts = [base];
  if (group.pending.length) parts.push(`${MARKER}${JSON.stringify(group)}]]`);
  const out = parts.filter(Boolean).join("\n\n");
  return out || null;
}
