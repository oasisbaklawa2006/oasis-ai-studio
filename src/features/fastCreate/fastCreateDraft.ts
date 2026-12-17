/**
 * Fast Create draft snapshot (session-scoped) + Full Editor handoff.
 *
 * Single-entry principle: everything the operator answers in Fast Create (sale type,
 * packaging, prices, qty per pack, edited suggestion text) is carried into the Full
 * Editor form patch so it is never asked twice. Persistence caveats stay honest:
 * `sale_type` has no products column (mapped onto product_class where one exists) and
 * price fields are read-model-only for this app (pricing write authority remains the
 * governed Sales Pricing Rules flow).
 */

import type { ReadinessCategoryLike } from "@/features/productAuthority/buildMeter";
import { labelStarterFromPack } from "@/features/productAuthority/packLogic";
import type { SaleType } from "@/features/productAuthority/saleType";
import {
  getSaleTypeRequirements,
  productClassForSaleType,
} from "@/features/productAuthority/saleType";
import {
  FAST_CREATE_CATEGORIES,
  type FastCreateCategoryKey,
} from "@/features/productDefaults/categoryDefaults";
import type { FastCreateSuggestions } from "./fastCreateSuggestions";

export const FAST_CREATE_DRAFT_STORAGE_KEY = "oasis-fast-create-draft-v2";

export const FAST_CREATE_PRODUCT_LINES = FAST_CREATE_CATEGORIES.filter(
  ({ key }) => key !== "other",
);

export type PackContentUnit = "pcs" | "g" | "kg";

/** Nuts and dragees use weight in the Full Editor as well. */
export function isWeightBasedFastCreateCategory(category: string): boolean {
  return category === "nuts" || category === "dragees";
}

export const PACK_CONTENT_UNITS: { key: PackContentUnit; label: string }[] = [
  { key: "pcs", label: "Pieces" },
  { key: "g", label: "Grams (g)" },
  { key: "kg", label: "Kilograms (kg)" },
];

export type FastCreateDraftSnapshot = {
  productName: string;
  categoryKey: FastCreateCategoryKey | "";
  saleType: SaleType;
  packagingCode: string | null;
  packagingLabel: string | null;
  qtyPerPack: string;
  /** What the pack-content quantity counts: pieces, grams or kilograms. */
  packContentUnit: PackContentUnit;
  mrp: string;
  b2bPrice: string;
  b2bEnabled: boolean;
  heroUrl: string | null;
  resolvedSku: string | null;
  suggestions: FastCreateSuggestions | null;
  /** Operator-edited suggestion text (overrides generated values). */
  editedDescription: string | null;
  editedAliases: string | null;
  editedWhatsappKeywords: string | null;
  /** Scanned or parsed barcode awaiting label association on create. */
  intakeBarcode: string | null;
};

export function emptyFastCreateDraft(): FastCreateDraftSnapshot {
  return {
    productName: "",
    categoryKey: "",
    saleType: "retail_ready_pack",
    packagingCode: null,
    packagingLabel: null,
    qtyPerPack: "",
    packContentUnit: "pcs",
    mrp: "",
    b2bPrice: "",
    b2bEnabled: false,
    heroUrl: null,
    resolvedSku: null,
    suggestions: null,
    editedDescription: null,
    editedAliases: null,
    editedWhatsappKeywords: null,
    intakeBarcode: null,
  };
}

export function loadFastCreateDraft(): FastCreateDraftSnapshot | null {
  try {
    const raw = sessionStorage.getItem(FAST_CREATE_DRAFT_STORAGE_KEY);
    if (!raw) return null;
    const stored = JSON.parse(raw) as Partial<FastCreateDraftSnapshot> & {
      categorySelected?: true;
    };
    const parsed = { ...emptyFastCreateDraft(), ...stored, heroUrl: null };
    if (typeof parsed.productName !== "string") {
      parsed.productName = "";
    }
    // Older Baklawa drafts may contain the former implicit default.
    if (
      (parsed.categoryKey === "baklawa" && !stored.categorySelected) ||
      !FAST_CREATE_PRODUCT_LINES.some(({ key }) => key === parsed.categoryKey)
    ) {
      parsed.categoryKey = "";
      parsed.resolvedSku = null;
      parsed.suggestions = null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function saveFastCreateDraft(snapshot: FastCreateDraftSnapshot) {
  try {
    sessionStorage.setItem(
      FAST_CREATE_DRAFT_STORAGE_KEY,
      JSON.stringify({ ...snapshot, heroUrl: null, categorySelected: !!snapshot.categoryKey }),
    );
  } catch {
    /* sessionStorage unavailable — draft simply won't survive navigation */
  }
}

export function clearFastCreateDraft() {
  try {
    sessionStorage.removeItem(FAST_CREATE_DRAFT_STORAGE_KEY);
  } catch {
    /* ignore */
  }
}

/** A visible piece-count field can only represent positive whole pieces, never grams. */
export function validFastCreatePieceCount(value: unknown): boolean {
  // Session snapshots may contain stale or malformed values; deny rather than crash.
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  // Reject exponential, hexadecimal, binary and decimal-point forms even when
  // JavaScript would coerce them to an integer. This is a count of whole pieces.
  if (!/^[0-9]+$/.test(trimmed)) return false;
  const parsed = Number(trimmed);
  return Number.isSafeInteger(parsed) && parsed > 0;
}

function allDigits(text: string): boolean {
  return [...text].every((char) => char >= "0" && char <= "9");
}

/** "500", "0.25" and ".5" are plain decimals; "5.", ".", "1e3" and "-2" are not. */
function isPlainPositiveDecimalText(text: string): boolean {
  const dot = text.indexOf(".");
  if (dot === -1) return text.length > 0 && allDigits(text);
  const fraction = text.slice(dot + 1);
  return allDigits(text.slice(0, dot)) && fraction.length > 0 && allDigits(fraction);
}

/** Pack-content quantity: whole pieces, or a positive plain decimal for grams / kilograms. */
export function validFastCreatePackQuantity(
  value: unknown,
  unit: PackContentUnit = "pcs",
): boolean {
  if (unit === "pcs") return validFastCreatePieceCount(value);
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed.length > 32) return false;
  // Plain decimal only (no exponent, sign, hex): digits, optionally one dot with digits after it.
  if (!isPlainPositiveDecimalText(trimmed)) return false;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) && parsed > 0 && Number.isFinite(parsed * 1000);
}

/** Fast Create build-meter categories — required set adapts to the selected sale type. */
export function fastCreateReadinessCategories(
  draft: FastCreateDraftSnapshot,
): ReadinessCategoryLike[] {
  const req = getSaleTypeRequirements(draft.saleType, { b2bEnabled: draft.b2bEnabled });
  const categories: ReadinessCategoryLike[] = [];

  categories.push({
    key: "name",
    label: "Product name",
    state: draft.productName.trim() ? "pass" : "missing",
    nextAction: draft.productName.trim() ? null : "Enter a product name.",
  });

  categories.push({
    key: "category",
    label: "Category",
    state: FAST_CREATE_PRODUCT_LINES.some(({ key }) => key === draft.categoryKey)
      ? "pass"
      : "missing",
    nextAction: draft.categoryKey ? null : "Select a product line.",
  });

  categories.push({
    key: "sku",
    label: "SKU",
    state: draft.resolvedSku ? "pass" : "warn",
    nextAction: draft.resolvedSku ? null : "Generate the structured SKU.",
  });

  if (req.requiresPackaging) {
    categories.push({
      key: "packaging",
      label: "Packaging",
      state: draft.packagingCode ? "pass" : "missing",
      nextAction: draft.packagingCode ? null : "Select the packaging type.",
    });
  }

  if (req.requiresQtyPerPack) {
    const weightRequired = isWeightBasedFastCreateCategory(draft.categoryKey);
    const valid =
      !(weightRequired && draft.packContentUnit === "pcs") &&
      validFastCreatePackQuantity(draft.qtyPerPack, draft.packContentUnit);
    categories.push({
      key: "qty_per_pack",
      label: "Pack content",
      state: valid ? "pass" : "missing",
      nextAction: valid
        ? null
        : weightRequired && draft.packContentUnit === "pcs"
          ? "Choose grams or kilograms for nuts and dragees."
          : draft.packContentUnit === "pcs"
            ? "Enter a positive whole number of pieces per pack."
            : "Enter the pack weight as a positive number (e.g. 500).",
    });
  }

  if (req.requiresMrp) {
    const mrp = Number(draft.mrp);
    categories.push({
      key: "mrp",
      label: "MRP",
      state: Number.isFinite(mrp) && mrp > 0 ? "pass" : "missing",
      nextAction: Number.isFinite(mrp) && mrp > 0 ? null : "Enter MRP.",
    });
  }

  if (req.requiresB2bPrice) {
    const b2b = Number(draft.b2bPrice);
    categories.push({
      key: "b2b_price",
      label: "B2B price",
      state: Number.isFinite(b2b) && b2b > 0 ? "pass" : "missing",
      nextAction: Number.isFinite(b2b) && b2b > 0 ? null : "Enter B2B price.",
    });
  }

  if (req.requiresHeroImage) {
    categories.push({
      key: "hero",
      label: "Hero image",
      state: "missing",
      nextAction: "Submit a private photo after product approval.",
    });
  }

  if (req.requiresExportFields) {
    categories.push({
      key: "export_fields",
      label: "Export details",
      state: "warn",
      nextAction: "Complete export fields in Full Editor.",
    });
  }

  return categories;
}

/** Media remains missing for publication, but does not prevent creating a product draft. */
export function fastCreateMissingDraftFields(categories: ReadinessCategoryLike[]): string[] {
  return categories.filter((c) => c.state === "missing" && c.key !== "hero").map((c) => c.label);
}

export function fastCreateReadinessScore(categories: ReadinessCategoryLike[]): number {
  if (categories.length === 0) return 0;
  const points: Record<ReadinessCategoryLike["state"], number> = { pass: 2, warn: 1, missing: 0 };
  const earned = categories.reduce((sum, c) => sum + points[c.state], 0);
  return Math.round((earned / (categories.length * 2)) * 100);
}

/**
 * Full Editor form patch from a Fast Create draft — the handoff that stops the same
 * data being asked twice. Only fields the form already understands are emitted.
 */
export function fastCreateFormPatchFromDraft(
  draft: FastCreateDraftSnapshot,
): Record<string, unknown> {
  const patch: Record<string, unknown> = {
    ...(draft.suggestions?.formPatch ?? {}),
    product_name: draft.productName.trim(),
  };

  const productClass = productClassForSaleType(draft.saleType);
  const requirements = getSaleTypeRequirements(draft.saleType, { b2bEnabled: draft.b2bEnabled });
  const unit = draft.packContentUnit;
  const hasVisibleContent =
    requirements.requiresQtyPerPack &&
    !(isWeightBasedFastCreateCategory(draft.categoryKey) && unit === "pcs") &&
    validFastCreatePackQuantity(draft.qtyPerPack, unit);
  const hasVisiblePieceCount = hasVisibleContent && unit === "pcs";
  if (productClass) patch.product_class = productClass;
  // Legacy session URLs and suggestion fields are not approved media authority.
  delete patch.hero_image_url;
  delete patch.image_url;
  if (draft.resolvedSku) patch.sku = draft.resolvedSku;
  if (draft.packagingCode) patch.packaging_code = draft.packagingCode;
  // Changing sale type can hide this field without clearing session state.
  // Never pass hidden or fractional values into the canonical pieces-per-pack column.
  if (hasVisiblePieceCount) patch.pcs_per_pack = String(Number(draft.qtyPerPack));
  else delete patch.pcs_per_pack;
  if (hasVisibleContent) {
    // Explicit unit travels with the quantity; a weight is never read as a piece count.
    patch.qty_per_pack = String(Number(draft.qtyPerPack));
    patch.qty_content_uom = unit;
    if (unit !== "pcs") {
      patch.net_weight_g = String(Number(draft.qtyPerPack) * (unit === "kg" ? 1000 : 1));
    }
  }
  if (draft.mrp && Number(draft.mrp) > 0) patch.mrp = draft.mrp;
  if (draft.b2bPrice && Number(draft.b2bPrice) > 0) patch.b2b_price = draft.b2bPrice;
  if (draft.editedDescription?.trim()) {
    patch.description = draft.editedDescription.trim();
  }

  const labelStarter = labelStarterFromPack(
    hasVisiblePieceCount ? Number(draft.qtyPerPack) : null,
    String(patch.primary_uom ?? "box"),
    draft.packagingLabel,
  );
  if (hasVisibleContent && unit !== "pcs") {
    const pack = draft.packagingLabel?.trim();
    patch.pack_size = `${Number(draft.qtyPerPack)} ${unit}${pack ? ` · ${pack}` : ""}`;
  } else if (labelStarter) patch.pack_size = labelStarter;
  else if (
    !hasVisiblePieceCount &&
    typeof patch.pack_size === "string" &&
    /\b\d+\s*(?:pcs|pieces)\b/i.test(patch.pack_size)
  ) {
    // The category suggestion may carry an unrelated default (e.g. 6 pcs box).
    // Never forward that unverified piece label after a hidden/invalid input.
    delete patch.pack_size;
  }
  if (draft.intakeBarcode) patch.intake_barcode = draft.intakeBarcode;

  return patch;
}
