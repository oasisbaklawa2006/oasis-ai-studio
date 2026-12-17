/** Carton fitment selection/edit rules (Core `carton_fitments`, `propose_carton_fitment_v1`). */
export type CartonFitment = {
  id: string;
  fitment_code: string;
  version: number;
  label: string;
  length_cm: number;
  width_cm: number;
  height_cm: number;
  empty_carton_weight_kg: number;
  cartons_per_pallet: number | null;
  pack_code: string;
  status: "active" | "pending_approval" | "superseded" | "rejected";
};

export type FitmentDraft = Pick<
  CartonFitment,
  | "fitment_code"
  | "label"
  | "length_cm"
  | "width_cm"
  | "height_cm"
  | "empty_carton_weight_kg"
  | "cartons_per_pallet"
  | "pack_code"
>;

/** A product inherits dimensions, empty weight and cartons/pallet from its chosen fitment. */
export function inheritFromFitment(f: CartonFitment) {
  return {
    carton_fitment_id: f.id,
    length_cm: f.length_cm,
    width_cm: f.width_cm,
    height_cm: f.height_cm,
    empty_carton_weight_kg: f.empty_carton_weight_kg,
    cartons_per_pallet: f.cartons_per_pallet,
    pack_code: f.pack_code,
  } as const;
}

export function toDraft(f: CartonFitment): FitmentDraft {
  return {
    fitment_code: f.fitment_code,
    label: f.label,
    length_cm: f.length_cm,
    width_cm: f.width_cm,
    height_cm: f.height_cm,
    empty_carton_weight_kg: f.empty_carton_weight_kg,
    cartons_per_pallet: f.cartons_per_pallet,
    pack_code: f.pack_code,
  };
}

export function fitmentChanged(base: FitmentDraft, next: FitmentDraft): boolean {
  return (
    base.label !== next.label ||
    base.length_cm !== next.length_cm ||
    base.width_cm !== next.width_cm ||
    base.height_cm !== next.height_cm ||
    base.empty_carton_weight_kg !== next.empty_carton_weight_kg ||
    base.cartons_per_pallet !== next.cartons_per_pallet ||
    base.pack_code !== next.pack_code
  );
}

export type FitmentValidation = { ok: true } | { ok: false; errors: string[] };

/** Mirrors Core checks so a doomed proposal is caught before the RPC call. */
export function validateFitmentDraft(d: FitmentDraft): FitmentValidation {
  const errors: string[] = [];
  if (!d.fitment_code.trim()) errors.push("Fitment code is required.");
  if (!d.label.trim()) errors.push("Label is required.");
  for (const [name, v] of [
    ["Length", d.length_cm],
    ["Width", d.width_cm],
    ["Height", d.height_cm],
  ] as const) {
    if (!(v > 0)) errors.push(`${name} must be greater than 0.`);
  }
  if (!Number.isFinite(d.empty_carton_weight_kg) || d.empty_carton_weight_kg < 0)
    errors.push("Empty carton weight must be a number, 0 or greater.");
  if (d.cartons_per_pallet !== null && !(d.cartons_per_pallet > 0))
    errors.push("Cartons per pallet must be greater than 0.");
  if (!/^[A-Z0-9_]{1,12}$/.test(d.pack_code)) errors.push("Pack code must be 1–12 of A–Z, 0–9, _.");
  return errors.length ? { ok: false, errors } : { ok: true };
}

/** Gross carton weight preview: packs per carton × gross pack weight + empty carton (unless overridden). */
export function previewGrossCartonWeightKg(input: {
  packsPerMasterCarton: number | null;
  grossWeightPerPackKg: number | null;
  emptyCartonWeightKg: number;
  overrideKg: number | null;
}): number | null {
  const ok = (v: number | null): v is number => v !== null && Number.isFinite(v);
  if (ok(input.overrideKg)) return input.overrideKg;
  if (!ok(input.packsPerMasterCarton) || !ok(input.grossWeightPerPackKg)) return null;
  if (!Number.isFinite(input.emptyCartonWeightKg)) return null;
  return +(
    input.packsPerMasterCarton * input.grossWeightPerPackKg +
    input.emptyCartonWeightKg
  ).toFixed(3);
}
