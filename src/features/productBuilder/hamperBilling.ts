import type { HamperBillingMode } from "./contract";

export type HamperComponent = {
  name: string;
  quantity: number;
  /** Component MRP per unit, if known. */
  mrp?: number | null;
  /** Component SKU's own GST rate (%); null/undefined = unknown. */
  gst_rate?: number | null;
  hsn_code?: string | null;
  is_primary_food_pack?: boolean;
  tax_gst_rate_override?: number | null;
  tax_hsn_override?: string | null;
};

export type HamperBillingGroup = {
  gst_rate: number | null;
  hsn_code: string | null;
  component_count: number;
  mrp_total: number;
};

export type HamperBillingPreview = {
  mode: HamperBillingMode;
  groups: HamperBillingGroup[];
  mrp_total: number;
  /** Warning codes the UI must show; never silently dropped. */
  warnings: Array<"COMBINED_SINGLE_LINE_APPLIES_HIGHEST_GST" | "INCOMPLETE_COMPONENT_GST_RATE">;
  /** True when a rate cannot be resolved and the hamper must not be priced/billed yet. */
  blocked: boolean;
};

/** Mirror of Core `hamper_billing_summary_v1` effective-rate rule (override → 5% food pack → own rate). */
export function effectiveComponentRate(c: HamperComponent): number | null {
  if (typeof c.tax_gst_rate_override === "number") return c.tax_gst_rate_override;
  if (c.is_primary_food_pack) return 5;
  return typeof c.gst_rate === "number" ? c.gst_rate : null;
}

export function previewHamperBilling(
  mode: HamperBillingMode,
  components: readonly HamperComponent[],
): HamperBillingPreview {
  const rows = components.map((c) => ({
    rate: effectiveComponentRate(c),
    hsn: (c.tax_hsn_override ?? c.hsn_code ?? null) || null,
    mrp: (typeof c.mrp === "number" ? c.mrp : 0) * c.quantity,
  }));
  const mrpTotal = rows.reduce((sum, r) => sum + r.mrp, 0);
  const hasUnknown = rows.length === 0 || rows.some((r) => r.rate === null);

  if (mode === "combined_single_line") {
    const known = rows.map((r) => r.rate).filter((r): r is number => r !== null);
    const warnings: HamperBillingPreview["warnings"] = hasUnknown
      ? ["INCOMPLETE_COMPONENT_GST_RATE"]
      : ["COMBINED_SINGLE_LINE_APPLIES_HIGHEST_GST"];
    // Highest rate across components (e.g. 18% when a 5% food pack ships with 18% decor); only shown when every rate is known.
    const rate = hasUnknown ? null : Math.max(...known);
    return {
      mode,
      groups: [
        { gst_rate: rate, hsn_code: null, component_count: rows.length, mrp_total: mrpTotal },
      ],
      mrp_total: mrpTotal,
      warnings,
      blocked: hasUnknown,
    };
  }

  const grouped = new Map<string, HamperBillingGroup>();
  for (const r of rows) {
    const key = `${r.rate ?? "?"}|${r.hsn ?? ""}`;
    const g = grouped.get(key) ?? {
      gst_rate: r.rate,
      hsn_code: r.hsn,
      component_count: 0,
      mrp_total: 0,
    };
    g.component_count += 1;
    g.mrp_total += r.mrp;
    grouped.set(key, g);
  }
  const groups = [...grouped.values()].sort(
    (a, b) => (a.gst_rate ?? Infinity) - (b.gst_rate ?? Infinity),
  );
  return {
    mode,
    groups,
    mrp_total: mrpTotal,
    warnings: hasUnknown ? ["INCOMPLETE_COMPONENT_GST_RATE"] : [],
    blocked: hasUnknown,
  };
}
