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
    l: /L\s*[:=]?\s*([\d.,]+)/i.exec(s)?.[1],
    w: /W\s*[:=]?\s*([\d.,]+)/i.exec(s)?.[1],
    h: /H\s*[:=]?\s*([\d.,]+)/i.exec(s)?.[1],
  };
  if (labelled.l && labelled.w && labelled.h) {
    return { l: clean(labelled.l), w: clean(labelled.w), h: clean(labelled.h) };
  }
  const nums = s.match(/[\d]+(?:[.,]\d+)?/g);
  if (nums && nums.length >= 3) {
    return { l: clean(nums[0]), w: clean(nums[1]), h: clean(nums[2]) };
  }
  return empty;
}

export function cartonCbm(d: CartonDims): number | null {
  return deriveCbmFromCm(d.l, d.w, d.h);
}
