import type { ProductEditTab } from "./productEditTabs";

export type ProductEditStepIssue = { field: string; message: string };

/** Instant, client-side gates for progressive Full Editor steps (no invented Core truth). */
export function validateProductEditStep(
  tab: ProductEditTab,
  form: Record<string, unknown>,
): { ok: boolean; issues: ProductEditStepIssue[] } {
  const issues: ProductEditStepIssue[] = [];
  if (tab === "identity") {
    if (!String(form.product_name ?? "").trim()) {
      issues.push({ field: "product_name", message: "Product name is required." });
    }
    if (!String(form.product_class ?? "").trim()) {
      issues.push({ field: "product_class", message: "Product family is required." });
    }
    const hasCategory = Boolean(String(form.category ?? "").trim());
    const hasProductType = Boolean(String(form.product_type ?? "").trim());
    if (!hasCategory && !hasProductType) {
      issues.push({
        field: "category",
        message: "Category or product type is required.",
      });
    }
  }
  if (tab === "uom") {
    if (!String(form.primary_uom ?? "").trim()) {
      issues.push({ field: "primary_uom", message: "Primary UOM is required." });
    }
  }
  if (tab === "dimensions") {
    const l = String(form.dimension_l_cm ?? "").trim();
    const w = String(form.dimension_w_cm ?? "").trim();
    const h = String(form.dimension_h_cm ?? "").trim();
    const anyDim = l || w || h;
    if (anyDim && !(l && w && h)) {
      issues.push({
        field: "dimension_l_cm",
        message: "Provide length, width and height together or leave all blank.",
      });
    }
  }
  return { ok: issues.length === 0, issues };
}
