/**
 * Client-side mirror of Core `hamper_billing_summary_v1` (Core PR #726) for *unsaved* BOM edits.
 * Rate per component: explicit override → 5 for a primary food pack → the component SKU's own rate.
 * The persisted hamper is always summarised by Core; this preview never replaces it.
 */
export type BomComponent = {
  key: string;
  childSku: string;
  qty: number;
  cost: number | null;
  componentMrp: number | null;
  isPrimaryFoodPack: boolean;
  mustBePremade: boolean;
  exportFlag: "standard" | "live_plant" | "artificial_faux";
  /** tax_gst_rate_override */
  gstOverride: number | null;
  /** The linked child SKU's own GST rate, when known. */
  childGstRate: number | null;
  hsn: string | null;
};

export type BillingMode = "itemized_by_gst" | "combined_single_line";

export type GstBucket = { rate: number | null; hsn: string | null; components: number };

export type HamperBillingPreview = {
  mode: BillingMode;
  buckets: GstBucket[];
  warnings: HamperWarning[];
  /** The single rate a combined line would apply (highest), or null when any rate is unknown. */
  combinedRate: number | null;
};

export type HamperWarning =
  | "INCOMPLETE_COMPONENT_GST_RATE"
  | "COMBINED_SINGLE_LINE_APPLIES_HIGHEST_GST";

const WARNING_COPY = new Map<HamperWarning, string>(
  Object.entries({
    INCOMPLETE_COMPONENT_GST_RATE:
      "At least one component has no GST rate. Set a rate or an override before billing this hamper.",
    COMBINED_SINGLE_LINE_APPLIES_HIGHEST_GST:
      "Combined single line bills the whole hamper at the highest component rate (18% when the outer box is 18%).",
  } as Record<HamperWarning, string>) as [HamperWarning, string][],
);

export function hamperWarningCopy(w: HamperWarning): string {
  return WARNING_COPY.get(w) ?? w;
}

export function effectiveComponentRate(c: BomComponent): number | null {
  if (c.gstOverride !== null) return c.gstOverride;
  if (c.isPrimaryFoodPack) return 5;
  return c.childGstRate;
}

export function previewHamperBilling(
  components: readonly BomComponent[],
  mode: BillingMode,
): HamperBillingPreview {
  const rated = components.map((c) => ({ rate: effectiveComponentRate(c), hsn: c.hsn }));
  const anyUnknown = rated.some((r) => r.rate === null);

  const groups = new Map<string, GstBucket>();
  for (const r of rated) {
    const id = `${r.rate ?? "?"}|${r.hsn ?? ""}`;
    const g = groups.get(id) ?? { rate: r.rate, hsn: r.hsn, components: 0 };
    g.components += 1;
    groups.set(id, g);
  }
  const known = rated.flatMap((r) => (r.rate === null ? [] : [r.rate]));
  const combinedRate = components.length === 0 || anyUnknown ? null : Math.max(...known);

  const warnings: HamperWarning[] = [];
  if (anyUnknown) warnings.push("INCOMPLETE_COMPONENT_GST_RATE");
  else if (mode === "combined_single_line")
    warnings.push("COMBINED_SINGLE_LINE_APPLIES_HIGHEST_GST");

  return {
    mode,
    buckets:
      mode === "combined_single_line"
        ? [{ rate: combinedRate, hsn: null, components: components.length }]
        : [...groups.values()].sort((a, b) => (b.rate ?? -1) - (a.rate ?? -1)),
    warnings,
    combinedRate,
  };
}
