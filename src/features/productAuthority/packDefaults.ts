/**
 * "Never ask twice": derive downstream unit fields from a chosen primary pack.
 * Every derived value is a *suggestion* applied only to blank fields, so staff edits always win.
 */
export type PackInput = {
  primary_pack_type?: string | null;
  qty_per_pack?: unknown;
  qty_content_uom?: string | null;
};

export type PackDefaults = {
  primary_pack_uom: string;
  /** Pack UOM / content UOM / primary UOM / pricing unit */
  primary_uom: string;
  b2b_uom: string;
  retail_uom: string;
  price_basis: string;
  b2b_price_basis: string;
  retail_price_basis: string;
  moq_uom: string;
  moq_value: string;
  increment_uom: string;
  increment_value: string;
};

const PACK_TO_UOM: Record<string, string> = {
  carton: "carton",
  box: "box",
  tray: "tray",
  basket: "basket",
  jar: "jar",
  packet: "packet",
  tub: "tub",
};

function packUomFor(packType: string | null | undefined): string {
  return (
    PACK_TO_UOM[
      String(packType ?? "")
        .trim()
        .toLowerCase()
    ] ?? ""
  );
}

/** Returns null when there is no concrete pack to derive from (type NA / blank). */
export function derivePackDefaults(input: PackInput): PackDefaults | null {
  const packUom = packUomFor(input.primary_pack_type);
  if (!packUom) return null;
  const qty = Number(String(input.qty_per_pack ?? ""));
  const hasQty = Number.isFinite(qty) && qty > 0;
  // Sold per pack: the pack is the pricing unit.
  const basis = `per ${packUom}`;
  // Logical MOQ: a retail-sized pack sells in whole packs; bigger cartons start at 1.
  const moqValue =
    packUom === "carton" || packUom === "tray" ? "1" : hasQty && qty >= 12 ? "1" : "6";
  return {
    primary_pack_uom: packUom,
    primary_uom: packUom,
    b2b_uom: packUom,
    retail_uom: packUom,
    price_basis: basis,
    b2b_price_basis: basis,
    retail_price_basis: basis,
    moq_uom: packUom,
    moq_value: moqValue,
    increment_uom: packUom,
    increment_value: "1",
  };
}

/** Only fill fields that are currently blank. */
export function fillBlankOnly(
  form: Record<string, unknown>,
  defaults: Partial<Record<string, string>>,
): Record<string, string> {
  const current = new Map(Object.entries(form));
  const patch = new Map<string, string>();
  for (const [key, value] of Object.entries(defaults)) {
    if (value === undefined) continue;
    const existing = current.get(key);
    if (existing === null || existing === undefined || String(existing).trim() === "") {
      patch.set(key, value);
    }
  }
  return Object.fromEntries(patch);
}
