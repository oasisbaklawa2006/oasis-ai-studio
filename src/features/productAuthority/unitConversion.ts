import {
  piecesPerKgFromPieceWeightGrams,
  pieceWeightGramsFromPiecesPerKg,
} from "./piecesPerKgCalculator";

const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(String(v).replace(/,/g, ""));
  return Number.isFinite(n) && n > 0 ? n : null;
};

export type ReciprocalEdit = "pieces_per_kg" | "approximate_piece_weight_g";

/**
 * When staff edit one field, return the reciprocal for the OTHER field only.
 * The edited field is never touched. Clearing the edited field clears the derived one.
 */
export function reciprocalPatch(
  edited: ReciprocalEdit,
  value: unknown,
): Partial<Record<ReciprocalEdit, string>> {
  const n = num(value);
  const other: ReciprocalEdit =
    edited === "pieces_per_kg" ? "approximate_piece_weight_g" : "pieces_per_kg";
  if (n === null) return { [other]: "" };
  if (edited === "pieces_per_kg") {
    return { approximate_piece_weight_g: String(pieceWeightGramsFromPiecesPerKg(n)) };
  }
  return { pieces_per_kg: String(piecesPerKgFromPieceWeightGrams(n)) };
}

/** Both values present must agree within tolerance (rounding of the two helpers). */
export function reciprocalConflict(
  piecesPerKg: unknown,
  pieceWeightG: unknown,
  tolerance = 0.03,
): string | null {
  const ppk = num(piecesPerKg);
  const g = num(pieceWeightG);
  if (ppk === null || g === null) return null;
  const expected = 1000 / g;
  const diff = Math.abs(expected - ppk);
  // pieces/kg is stored rounded to a whole number, so allow half a piece of slack.
  // The generated weight is rounded to 0.01 g: accept a weight that rounds to the one implied by pieces/kg.
  const impliedG = 1000 / ppk;
  const weightRoundsTo = Math.abs(impliedG - g) <= 0.005 + 1e-9;
  if (diff <= 0.5 || weightRoundsTo || diff / Math.max(expected, ppk) <= tolerance) return null;
  return `Pieces per kg (${ppk}) and grams per piece (${g}) contradict each other — about ${Math.round(expected)} pieces per kg is expected for ${g} g. Change one and the other updates itself.`;
}

export type ConversionNoteInput = {
  pieces_per_kg?: unknown;
  approximate_piece_weight_g?: unknown;
  primary_pack_uom?: string | null;
  qty_per_pack?: unknown;
  qty_content_uom?: string | null;
};

/** Auto note built only from verified inputs. Empty string when nothing is verified. */
export function buildConversionNote(input: ConversionNoteInput): string {
  const parts: string[] = [];
  const ppk = num(input.pieces_per_kg);
  if (ppk !== null) parts.push(`Approx. ${Math.round(ppk)} pieces per kg`);
  const qty = num(input.qty_per_pack);
  const pack = (input.primary_pack_uom ?? "").trim().toLowerCase();
  const content = (input.qty_content_uom ?? "").trim().toLowerCase();
  if (qty !== null && pack && content) parts.push(`1 ${pack} = ${qty} ${content}`);
  return parts.join("; ");
}

/** Final stored note: auto text plus optional special instructions. */
export function composeConversionNote(auto: string, special: string | null | undefined): string {
  const extra = (special ?? "").trim();
  return [auto, extra].filter(Boolean).join(" — ");
}
