export type BuilderDraftInputs = {
  cartonCount: string;
  storageModes?: readonly string[];
};

export function serializeBuilderDraft(inputs: BuilderDraftInputs) {
  const raw = inputs.cartonCount.trim();
  const count = raw ? Number(raw) : null;
  if (count !== null && (!/^\d+$/.test(raw) || !Number.isSafeInteger(count) || count < 1)) {
    throw new Error("Packs per master carton must be a positive whole number.");
  }
  return {
    packing: count === null ? {} : { packs_per_master_carton: count },
    productBuilder: inputs.storageModes ? { storage_modes: [...inputs.storageModes] } : {},
  };
}

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export function readBuilderDraft(payload: unknown): BuilderDraftInputs {
  const draft = object(payload);
  const count = object(draft.packing).packs_per_master_carton;
  const modes = object(draft.product_builder).storage_modes;
  return {
    cartonCount:
      typeof count === "number" && Number.isSafeInteger(count) && count > 0 ? String(count) : "",
    storageModes: Array.isArray(modes)
      ? modes.filter(
          (mode): mode is string => mode === "ambient" || mode === "chilled" || mode === "frozen",
        )
      : undefined,
  };
}
