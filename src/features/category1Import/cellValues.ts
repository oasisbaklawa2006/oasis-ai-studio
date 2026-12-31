/**
 * Reads cells the way people and Excel write them. Only unambiguous forms are accepted; anything else is
 * reported, never guessed.
 */

/** Plain digits, or digits grouped with commas (1,750 and 1,00,000). */
const NUMBER = /^-?(\d+|\d{1,3}(,\d{2,3})*,\d{3})(\.\d+)?$/;

export function readNumber(typed: string, percent = false): number | null {
  let text = typed
    .trim()
    .replace(/^(₹|rs\.?|inr)\s*/i, "")
    .replace(/\s*\/-$/, "");
  if (percent) text = text.replace(/\s*%$/, "");
  return NUMBER.test(text) ? Number(text.replaceAll(",", "")) : null;
}

/** HSN codes have 4, 6 or 8 digits, so an odd count is a leading zero Excel removed. */
export function readHsn(typed: string): string {
  const digits = typed.replace(/[\s.]/g, "");
  if (!/^\d+$/.test(digits)) return typed;
  return [3, 5, 7].includes(digits.length) ? `0${digits}` : digits;
}

export const isHsn = (code: string): boolean => /^(\d{4}|\d{6}|\d{8})$/.test(code);

export const DEPARTMENTS = new Set([
  "ready_goods_store",
  "packing_assembly",
  "third_party_goods_store",
]);

/** The values Core's `products_production_department_check` allows. */
export const PRODUCTION_DEPARTMENTS = new Set([
  "arabic_sweets",
  "dragees",
  "fusion_sweets",
  "chocolates_confectionery",
  "seasoned_nuts_mixes",
  "bakery",
  "dates",
  "semi_prepared",
]);

/** "Chocolates & Confectionery" → chocolates_confectionery; an unknown name is kept as typed. */
export function readDepartment(typed: string, known: ReadonlySet<string>): string {
  const code = typed
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_");
  return known.has(code) ? code : typed;
}

const UNIT_SPELLINGS = new Map(
  Object.entries({
    kg: ["kg", "kgs", "kilo", "kilos", "kilogram", "kilograms"],
    grams: ["g", "gm", "gms", "gr", "gram", "grams"],
    pcs: ["pc", "pcs", "piece", "pieces", "nos"],
    box: ["box", "boxes"],
    carton: ["carton", "cartons", "ctn"],
    tray: ["tray", "trays"],
    pack: ["pack", "packs", "pkt"],
    packet: ["packet", "packets"],
    jar: ["jar", "jars"],
    tub: ["tub", "tubs"],
    litre: ["l", "ltr", "litre", "litres", "liter", "liters"],
    ml: ["ml"],
    bundle: ["bundle", "bundles"],
    basket: ["basket", "baskets"],
    bag: ["bag", "bags"],
  }).flatMap(([unit, spellings]) => spellings.map((spelling) => [spelling, unit] as const)),
);

export function readUnit(typed: string): string {
  return UNIT_SPELLINGS.get(typed.trim().toLowerCase().replace(/\.$/, "")) ?? typed;
}

export const UNITS: ReadonlySet<string> = new Set(UNIT_SPELLINGS.values());
