import { DEPARTMENTS, isHsn, PRODUCTION_DEPARTMENTS, UNITS } from "./cellValues";
import { menuSkuCodes, withMenuTaxDefaults } from "./menuTaxonomy";
import type { Category1AuthorityRow, ValidationIssue } from "./types";

function isPositiveNumber(value: number | null | undefined): boolean {
  return value != null && Number.isFinite(value) && value >= 0;
}

export function validateCategory1Row(row: Category1AuthorityRow): ValidationIssue[] {
  const issues: ValidationIssue[] = [];

  if (!row.product_name?.trim()) {
    issues.push({
      level: "error",
      code: "missing_product_name",
      message: "Product name is required",
    });
  }

  if (!row.category?.trim()) {
    issues.push({
      level: "error",
      code: "missing_category",
      message: "Category is required",
    });
  }

  const tax = withMenuTaxDefaults(row);
  if (!tax.hsn_code) {
    issues.push({
      level: "error",
      code: "missing_hsn_code",
      message: "HSN code missing. This category needs one before it can be approved",
    });
  }
  if (tax.gst_rate == null) {
    issues.push({
      level: "warning",
      code: "missing_gst_rate",
      message: "GST rate missing, so no buyer price can be proposed",
    });
  }

  if (!row.sku?.trim()) {
    // Core issues the SKU on approval, from the menu category.
    if (row.category?.trim() && !menuSkuCodes(row)) {
      issues.push({
        level: "error",
        code: "unknown_category",
        message: `"${row.category}" is not a menu category, so no SKU can be issued for it`,
      });
    }
  } else if (row.sku.length > 64) {
    issues.push({
      level: "error",
      code: "sku_too_long",
      message: "SKU must be 64 characters or fewer",
    });
  }

  if (row.main_department && !DEPARTMENTS.has(row.main_department)) {
    issues.push({
      level: "warning",
      code: "unknown_department",
      message: `Unknown main_department "${row.main_department}" — will need review`,
    });
  }

  if (row.production_department && !PRODUCTION_DEPARTMENTS.has(row.production_department)) {
    issues.push({
      level: "error",
      code: "unknown_production_department",
      message: `Unknown production_department "${row.production_department}". Use one of: ${[...PRODUCTION_DEPARTMENTS].join(", ")}`,
    });
  }

  if (row.primary_uom && !UNITS.has(row.primary_uom)) {
    issues.push({
      level: "warning",
      code: "unknown_uom",
      message: `UOM "${row.primary_uom}" is not in the standard list`,
    });
  }

  for (const { column, typed } of row.unreadable ?? []) {
    issues.push({
      level: "error",
      code: `unreadable_${column}`,
      message: `${column} "${typed}" is not a plain number. Type digits only; units go in their own column`,
    });
  }

  if (tax.hsn_code && !isHsn(tax.hsn_code)) {
    issues.push({
      level: "error",
      code: "invalid_hsn_code",
      message: `HSN code "${tax.hsn_code}" must be 4, 6 or 8 digits`,
    });
  }

  if (row.gst_rate != null && row.gst_rate > 0 && row.gst_rate < 1) {
    issues.push({
      level: "error",
      code: "gst_is_a_fraction",
      message: `GST rate ${row.gst_rate} looks like an Excel percentage cell. Type the number alone, for example 5`,
    });
  }

  if ((row.b2b_price ?? 0) > 0 && !(row.b2b_uom ?? row.primary_uom)) {
    issues.push({
      level: "warning",
      code: "missing_price_unit",
      message: "No unit, so no buyer price will be proposed",
    });
  }

  if ((row.moq_value ?? 0) > 0 && !row.moq_uom) {
    issues.push({
      level: "warning",
      code: "missing_moq_unit",
      message: "No moq_uom, so no minimum order will be proposed",
    });
  }

  for (const [field, value] of [
    ["mrp", row.mrp],
    ["b2b_price", row.b2b_price],
    ["export_price", row.export_price],
    ["gst_rate", row.gst_rate],
    ["moq_value", row.moq_value],
    ["approximate_piece_weight_g", row.approximate_piece_weight_g],
  ] as const) {
    if (value != null && !isPositiveNumber(value)) {
      issues.push({
        level: "error",
        code: `invalid_${field}`,
        message: `${field} must be a non-negative number`,
      });
    }
  }

  if (row.gst_rate != null && (row.gst_rate < 0 || row.gst_rate > 100)) {
    issues.push({
      level: "warning",
      code: "gst_out_of_range",
      message: "GST rate is outside 0–100%",
    });
  }

  if (row.source_page != null && (!Number.isInteger(row.source_page) || row.source_page < 1)) {
    issues.push({
      level: "warning",
      code: "invalid_source_page",
      message: "source_page should be a positive integer",
    });
  }

  return issues;
}
