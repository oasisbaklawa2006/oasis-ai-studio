/**
 * Shared pack / MOQ authority between Full Editor Tab 1 (Product Builder) and Tab 2 (Pack, UOM & Pricing).
 * Tab 2 product form fields are canonical for unsaved drafts; builder `order_moq_*` mirrors them on saved rows.
 */

const PACK_UNIT_UOMS = new Set(["box", "pack", "carton", "tray", "basket", "jar", "packet", "tub"]);

export function primaryPackTypeIsNa(type: unknown): boolean {
  const t = String(type ?? "").trim();
  return t === "" || t.toUpperCase() === "NA";
}

/** Live primary-pack summary — always from operator-facing qty_per_pack, never legacy pcs_per_pack alone. */
export function getPrimaryPackPreview(form: Record<string, unknown>): string {
  if (primaryPackTypeIsNa(form.primary_pack_type)) return "";
  const packUom = String(form.primary_pack_uom ?? "").trim();
  const contentUom = String(form.qty_content_uom ?? "").trim();
  const qtyRaw = String(form.qty_per_pack ?? "").trim();
  if (!packUom || !contentUom || !qtyRaw) return "";
  const qty = Number(qtyRaw);
  if (!Number.isFinite(qty) || qty <= 0) return "";
  return `1 ${packUom} = ${qtyRaw} ${contentUom}`;
}

export function effectiveSellableMoqUom(form: Record<string, unknown>): string {
  const pack = String(form.primary_pack_uom ?? "").trim();
  if (pack && !primaryPackTypeIsNa(form.primary_pack_type)) return pack;
  const primary = String(form.primary_uom ?? "").trim();
  if (primaryPackTypeIsNa(form.primary_pack_type)) {
    return primary && !PACK_UNIT_UOMS.has(primary) ? primary : "";
  }
  return primary;
}

export function shouldDefaultMoqUomToPack(moqUom: unknown, targetPackUom: string): boolean {
  const current = String(moqUom ?? "").trim();
  if (!targetPackUom) return false;
  if (!current) return true;
  if (current === targetPackUom) return false;
  if (current === "kg" && PACK_UNIT_UOMS.has(targetPackUom)) return true;
  return false;
}

/** Patch MOQ / increment UOM to follow active primary packing or primary UOM when still on stray defaults. */
export function syncMoqIncrementUomPatch(form: Record<string, unknown>): Record<string, string> {
  const target = effectiveSellableMoqUom(form);
  if (!target) return {};
  const patch: Record<string, string> = {};
  if (shouldDefaultMoqUomToPack(form.moq_uom, target)) patch.moq_uom = target;
  if (shouldDefaultMoqUomToPack(form.increment_uom, target)) patch.increment_uom = target;
  return patch;
}

/** When Pack UOM changes, migrate MOQ/increment UOMs that still matched the previous pack. */
export function migrateMoqUomOnPackChange(
  previousPackUom: string,
  nextPackUom: string,
  currentUom: unknown,
): string | undefined {
  const prev = previousPackUom.trim();
  const next = nextPackUom.trim();
  const current = String(currentUom ?? "").trim();
  if (!next) return undefined;
  if (!current || current === prev || current === "kg") return next;
  return undefined;
}

export function patchMoqUomsOnPackUomChange(
  form: Record<string, unknown>,
  previousPackUom: string,
  nextPackUom: string,
): Record<string, string> {
  const patch: Record<string, string> = {
    ...syncMoqIncrementUomPatch({ ...form, primary_pack_uom: nextPackUom }),
  };
  const moq = migrateMoqUomOnPackChange(previousPackUom, nextPackUom, form.moq_uom);
  if (moq) patch.moq_uom = moq;
  const inc = migrateMoqUomOnPackChange(previousPackUom, nextPackUom, form.increment_uom);
  if (inc) patch.increment_uom = inc;
  return patch;
}

export type MoqPackingValidation = { ok: true } | { ok: false; message: string };

export function validateMoqAgainstPrimaryPacking(
  form: Record<string, unknown>,
): MoqPackingValidation {
  const moqUom = String(form.moq_uom ?? "").trim();
  const incrementUom = String(form.increment_uom ?? "").trim();
  const moqValue = String(form.moq_value ?? "").trim();
  const incrementValue = String(form.increment_value ?? "").trim();

  if (primaryPackTypeIsNa(form.primary_pack_type)) {
    if (
      (moqUom && PACK_UNIT_UOMS.has(moqUom)) ||
      (incrementUom && PACK_UNIT_UOMS.has(incrementUom))
    ) {
      return {
        ok: false,
        message:
          "Primary Pack Type is N/A — clear pack-based MOQ / increment UOM (box, pack, jar, …) or define Primary Packing on the Pack, UOM & Pricing tab.",
      };
    }
    return { ok: true };
  }

  const packUom = String(form.primary_pack_uom ?? "").trim();
  if (!packUom) return { ok: true };

  if (moqValue && moqUom && moqUom !== packUom) {
    return {
      ok: false,
      message: `MOQ UOM (${moqUom}) should match Pack UOM (${packUom}) unless a conversion rule applies.`,
    };
  }
  if (incrementValue && incrementUom && incrementUom !== packUom && incrementUom !== moqUom) {
    return {
      ok: false,
      message: `Increment UOM (${incrementUom}) should match Pack UOM (${packUom}) or MOQ UOM (${moqUom || packUom}).`,
    };
  }
  return { ok: true };
}

export function moqUomMismatchWithPacking(form: Record<string, unknown>): boolean {
  const validation = validateMoqAgainstPrimaryPacking(form);
  return validation.ok === false;
}

export function primaryPackUomMismatchWarning(form: Record<string, unknown>): string | null {
  const validation = validateMoqAgainstPrimaryPacking(form);
  return validation.ok === false ? validation.message : null;
}

export function moqIncrementUomMismatch(form: Record<string, unknown>): boolean {
  const moq = String(form.moq_uom ?? "").trim();
  const inc = String(form.increment_uom ?? "").trim();
  return !!moq && !!inc && moq !== inc;
}

export type FormPackMoqBridgeMode = {
  /** Mirror Tab 2 values into builder display and draft serialization. */
  syncFromForm: boolean;
  lockBuilderOrderMoq: boolean;
  lockBuilderDispatch: boolean;
};

export type FormPackMoqBridge = {
  syncFromForm: boolean;
  lockBuilderOrderMoq: boolean;
  lockBuilderDispatch: boolean;
  moqValue: string;
  moqUom: string;
  incrementValue: string;
  incrementUom: string;
  dispatchMinValue: string;
  dispatchMinUom: string;
  packsPerMasterCarton: string;
  primaryPackPreview: string;
  primaryPackType: string;
  primaryPackUom: string;
  primaryUom: string;
  onChange: (patch: Partial<FormPackMoqBridgeFields>) => void;
};

export type FormPackMoqBridgeFields = Pick<
  FormPackMoqBridge,
  | "moqValue"
  | "moqUom"
  | "incrementValue"
  | "incrementUom"
  | "dispatchMinValue"
  | "dispatchMinUom"
  | "packsPerMasterCarton"
>;

export function formPackMoqBridgeFromForm(
  form: Record<string, unknown>,
  onPatch: (patch: Record<string, unknown>) => void,
  mode: FormPackMoqBridgeMode,
): FormPackMoqBridge {
  return {
    ...mode,
    moqValue: String(form.moq_value ?? ""),
    moqUom: String(form.moq_uom ?? ""),
    incrementValue: String(form.increment_value ?? ""),
    incrementUom: String(form.increment_uom ?? ""),
    dispatchMinValue: String(form.dispatch_min_qty ?? form.order_moq_value ?? ""),
    dispatchMinUom: String(form.dispatch_min_uom ?? form.order_moq_uom ?? ""),
    packsPerMasterCarton: String(form.packs_per_master_carton ?? ""),
    primaryPackPreview: getPrimaryPackPreview(form),
    primaryPackType: String(form.primary_pack_type ?? ""),
    primaryPackUom: String(form.primary_pack_uom ?? ""),
    primaryUom: String(form.primary_uom ?? ""),
    onChange: (patch) => {
      const mapped: Record<string, unknown> = {};
      if (patch.moqValue !== undefined) mapped.moq_value = patch.moqValue;
      if (patch.moqUom !== undefined) mapped.moq_uom = patch.moqUom;
      if (patch.incrementValue !== undefined) mapped.increment_value = patch.incrementValue;
      if (patch.incrementUom !== undefined) mapped.increment_uom = patch.incrementUom;
      if (patch.dispatchMinValue !== undefined) mapped.dispatch_min_qty = patch.dispatchMinValue;
      if (patch.dispatchMinUom !== undefined) mapped.dispatch_min_uom = patch.dispatchMinUom;
      if (patch.packsPerMasterCarton !== undefined) {
        mapped.packs_per_master_carton = patch.packsPerMasterCarton;
      }
      if (Object.keys(mapped).length > 0) onPatch(mapped);
    },
  };
}

/** After builder hydrate, prefer Tab 2 MOQ when builder order MOQ is empty or still on kg default for packed goods. */
export function builderOrderMoqFromForm(
  form: Record<string, unknown>,
  loaded: { value: string; uom: string },
): { value: string; uom: string } {
  const formValue = String(form.moq_value ?? "").trim();
  const formUom = String(form.moq_uom ?? "").trim();
  if (!formValue && !formUom) return loaded;
  const target = effectiveSellableMoqUom(form);
  const useForm =
    !loaded.value ||
    (shouldDefaultMoqUomToPack(loaded.uom, target) && formUom && formUom === target);
  if (!useForm) return loaded;
  return { value: formValue, uom: formUom || loaded.uom };
}
