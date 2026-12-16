import { deriveCbmFromCm } from "./shippingDimensions";

export type CartonDims = { l: string; w: string; h: string };

const clean = (v: unknown) => {
  const n = Number(String(v ?? "").replace(/,/g, ""));
  return Number.isFinite(n) && n > 0 ? String(n) : "";
};

/** Canonical text stored in `carton_dimensions_cm`. Empty unless all three are valid. */
export function composeCartonDimensionsText(d: CartonDims): string {
  const l = clean(d.l);
  const w = clean(d.w);
  const h = clean(d.h);
  return l && w && h ? `L ${l} cm × W ${w} cm × H ${h} cm` : "";
}

/** Parse "L 40 cm × W 30 cm × H 20 cm", "40x30x20", "40 × 30 × 20 cm". */
export function parseCartonDimensionsText(text: unknown): CartonDims {
  const empty: CartonDims = { l: "", w: "", h: "" };
  const s = String(text ?? "");
  if (!s.trim()) return empty;
  const labelled = {
    l: /\bL\s{0,3}[:=]?\s{0,3}(\d[\d.,]{0,15})/i.exec(s)?.[1],
    w: /\bW\s{0,3}[:=]?\s{0,3}(\d[\d.,]{0,15})/i.exec(s)?.[1],
    h: /\bH\s{0,3}[:=]?\s{0,3}(\d[\d.,]{0,15})/i.exec(s)?.[1],
  };
  if (labelled.l && labelled.w && labelled.h) {
    return { l: clean(labelled.l), w: clean(labelled.w), h: clean(labelled.h) };
  }
  const [first, second, third] = s.match(/\d{1,9}(?:[.,]\d{1,6})?/g) ?? [];
  if (first && second && third) {
    return { l: clean(first), w: clean(second), h: clean(third) };
  }
  return empty;
}

export function cartonCbm(d: CartonDims): number | null {
  return deriveCbmFromCm(d.l, d.w, d.h);
}
