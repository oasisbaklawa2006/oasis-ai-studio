import { appendLiveLegalFieldsToContributorCompliance } from "@/features/catalogueDrafts/catalogueProductDraftApproval";
import {
  readIntakeBarcode,
  submitFastCreateProductDraft,
  withReviewedIntakeBarcode,
} from "@/features/fastCreate/fastCreateIntakeBarcode";
import { getPersistableFastCreateAliases } from "@/features/governedAiExtraction/fastCreateEnrichment";
import { assertMobileProductCreateSaveAllowed } from "@/features/mobileProductCreate";
import {
  getSaleTypeRequirements,
  productClassForSaleType,
  type SaleType,
} from "@/features/productAuthority/saleType";
import {
  assertStructuredSkuForSave,
  skuPackagingSegment,
} from "@/features/productAuthority/skuGuard";
import { cartonCountForPack } from "@/features/productBuilder/archetypes";
import { withProductBuilder } from "@/features/productBuilder/buildProductBuilderPayload";
import type { ProductBuilderForm } from "@/features/productBuilder/contract";
import type { FastCreateCategoryKey } from "@/features/productDefaults/categoryDefaults";
import { assertNoBlockingProductCollisions } from "@/features/productGovernance/productDuplicateContract";
import { factualCompositionDraftPayload } from "@/features/productTruth/productFactualCompositionCanonical";
import { withCompanyLabelDefaults } from "@/lib/companyIdentity";
import { stripUnapprovedComplianceFields } from "@/lib/compliance/aiComplianceSafety";
import { canWriteProductsDirectly, isCatalogueContributor } from "@/shared/auth/centralPermissions";
import {
  isWeightBasedFastCreateCategory,
  validFastCreatePackQuantity,
  validFastCreatePieceCount,
} from "./fastCreateDraft";
import { type FastCreateSkuCodeSet, resolveFastCreateSkuCodes } from "./fastCreateSkuCodes";
import { type FastCreateSuggestions, generateFastCreateSku } from "./fastCreateSuggestions";

export const FAST_CREATE_SKU_BLOCK_MESSAGE =
  "Structured SKU could not be generated. Ensure sku_code_rules are configured and generate_oasis_sku RPC is deployed. Placeholder SKUs (DRAFT-*, OAS-FC-*) are blocked.";

/** Resolve structured Oasis SKU for Fast Create — throws if RPC/rules unavailable. */
export async function requireFastCreateSku(
  categoryKey: FastCreateCategoryKey = "other",
  existing?: string | null,
  packagingCode?: string | null,
): Promise<{ sku: string; codes: FastCreateSkuCodeSet }> {
  const trimmed = existing?.trim();
  if (trimmed) {
    const existingCheck = assertStructuredSkuForSave(trimmed);
    if (existingCheck.ok) {
      const skuPackaging = skuPackagingSegment(existingCheck.sku);
      if (!packagingCode || skuPackaging === packagingCode) {
        return {
          sku: existingCheck.sku,
          codes: {
            ...resolveFastCreateSkuCodes(categoryKey),
            ...(skuPackaging ? { packaging_code: skuPackaging } : {}),
          },
        };
      }
    }
  }

  const generated = await generateFastCreateSku(
    categoryKey,
    packagingCode ? { packaging_code: packagingCode } : undefined,
  );
  if (!generated) {
    throw new Error(FAST_CREATE_SKU_BLOCK_MESSAGE);
  }

  const check = assertStructuredSkuForSave(generated.sku);
  if (check.ok === false) {
    throw new Error(check.reason || FAST_CREATE_SKU_BLOCK_MESSAGE);
  }
  return generated;
}

export const FAST_CREATE_UNSUPPORTED_CLASS_MESSAGE_PREFIX =
  "has no supported catalogue classification yet";

export type FastCreateSaveInput = {
  suggestions: FastCreateSuggestions;
  heroUrl: string | null;
  roles: string[];
  categoryKey: FastCreateCategoryKey;
  resolvedSku?: string | null;
  extraFormPatch?: Record<string, unknown>;
  saleType?: SaleType;
  /** Optional Product Builder v1 fields sent as `product_builder` in the draft payload (Core #726/#727). */
  productBuilder?: ProductBuilderForm | null;
};

export type FastCreateSaveResult =
  | {
      draft: true;
      draftId: string;
      alreadyPending: boolean;
    }
  | {
      /** @deprecated Compatibility shape for callers compiled before Point27. The canonical implementation never returns it. */
      id: string;
      sku: string;
    };

/**
 * A reviewed pack-content quantity is an explicit piece count, never a weight,
 * tray, carton, MOQ or conversion factor. This is draft-only evidence; Core
 * #486 must separately authorize final Product Master persistence.
 */
export type FastCreateContentQuantity = Readonly<{ value: number; unit: "pcs" | "g" | "kg" }>;

export function verifiedFastCreatePieceQuantity(
  saleType: SaleType | undefined,
  operatorValue: unknown,
): FastCreateContentQuantity | null {
  // Any quantity hidden by the current sale type must be discarded.
  if (!saleType || !getSaleTypeRequirements(saleType).requiresQtyPerPack) return null;
  if (!validFastCreatePieceCount(operatorValue)) {
    throw new Error("Enter a positive whole number of pieces per pack before submitting.");
  }
  return { value: Number(operatorValue), unit: "pcs" };
}

/**
 * Map Core's submission receipt to truthful UI behavior. A duplicate pending
 * SKU is an idempotent no-op, NOT a new submission or an update to the earlier
 * payload. Retain all unsaved operator inputs on that path.
 */
export function resolveFastCreateSubmitReceipt(
  result: FastCreateSaveResult,
  requiresHero = false,
): {
  clearDraft: boolean;
  navigateTo: string | null;
  tone: "success" | "warning";
  message: string;
  /**
   * Used when the save finishes after the draft it was started from was discarded or
   * replaced. It must not promise navigation or claim anything about the current draft.
   */
  detachedMessage: string;
} {
  const untouched = "The draft you are working on now was not changed.";
  if ("draft" in result) {
    if (result.alreadyPending) {
      return {
        clearDraft: false,
        navigateTo: null,
        tone: "warning",
        message:
          "This SKU already has a pending draft. Your new changes were NOT submitted or saved to that draft. Inputs remain here; review the existing draft in Approval Inbox.",
        detachedMessage: `A save that was in progress finished after the draft changed. Its SKU already had a pending draft, so nothing new was submitted (see Approval Inbox). ${untouched}`,
      };
    }
    return {
      clearDraft: true,
      navigateTo: requiresHero
        ? `/products/new/fast/media?draft=${encodeURIComponent(result.draftId)}`
        : "/approvals",
      tone: "success",
      message: requiresHero
        ? "Product draft submitted. Submit the hero photo after product approval."
        : "Product draft submitted for approval.",
      detachedMessage: `A save that was in progress finished after the draft changed: its product draft was submitted for approval (see Approval Inbox). ${untouched}`,
    };
  }
  return {
    clearDraft: true,
    navigateTo: `/products/${result.id}`,
    tone: "success",
    message: `Product draft created (${result.sku}) — opening full editor.`,
    detachedMessage: `A save that was in progress finished after the draft changed: product draft ${result.sku} was created and is available in Products. ${untouched}`,
  };
}

/** A generated reminder to write copy is not copy: submit nothing, so the product shows as missing it. */
function writtenCopy(form: Record<string, unknown>) {
  const reminder = String(form.description ?? "").includes("Add authoritative product description");
  if (!reminder) {
    return { description: form.description, short_description: form.short_description };
  }
  const name = String(form.product_name ?? "").trim();
  const short = String(form.short_description ?? "");
  const generated = short === `${name}.` || short.startsWith(`${name} — `);
  return { description: null, short_description: generated ? null : form.short_description };
}

/** Build the grouped catalogue_product_drafts payload for Fast Create. */
export function buildFastCreateGroupedDraftPayload(
  form: Record<string, unknown>,
  _heroUrl: string | null,
  suggestions: FastCreateSuggestions,
  skuResult: { sku: string; codes: FastCreateSkuCodeSet },
  contentQuantity: FastCreateContentQuantity | null = null,
): Record<string, unknown> {
  const persistableAliases = getPersistableFastCreateAliases(suggestions);
  const cartonCount = cartonCountForPack("loose_countable", skuResult.codes.packaging_code);
  return {
    identity: {
      product_name: form.product_name,
      product_class: form.product_class,
      product_type: form.product_type,
      category: form.category,
      subcategory: form.subcategory,
      ...writtenCopy(form),
      main_department: form.main_department,
      production_department: form.production_department,
    },
    compliance: withCompanyLabelDefaults(
      appendLiveLegalFieldsToContributorCompliance(
        {
          hsn_code: form.hsn_code,
          gst_rate: form.gst_rate,
          allergen_warnings: form.allergen_warnings,
          ...factualCompositionDraftPayload(form),
        },
        form,
      ),
    ),
    // Core's approval RPC consumes tax and prices from the pricing group.
    // These are the same guarded form values submitted for human review.
    ...([form.hsn_code, form.gst_rate, form.mrp, form.b2b_price].some(
      (value) => value !== undefined && value !== null && value !== "",
    )
      ? {
          pricing: {
            hsn: form.hsn_code,
            gst_rate: form.gst_rate,
            mrp: form.mrp,
            b2b_price: form.b2b_price,
          },
        }
      : {}),
    media: {
      hero_image_url: null,
    },
    ...(contentQuantity || cartonCount !== null
      ? {
          packing: {
            ...(contentQuantity ? { content_quantity: contentQuantity } : {}),
            ...(cartonCount === null ? {} : { packs_per_master_carton: cartonCount }),
          },
        }
      : {}),
    search: {
      suggested_aliases: persistableAliases.aliases.map((a) => a.alias),
      whatsapp_keywords: persistableAliases.whatsappKeywords,
      search_keywords: persistableAliases.searchKeywords,
    },
    sku_draft: {
      sku: skuResult.sku,
      division_code: skuResult.codes.division_code,
      category_code: skuResult.codes.category_code,
      subcategory_code: skuResult.codes.subcategory_code,
      packaging_code: skuResult.codes.packaging_code,
      note: "Structured SKU proposed by Fast Create — finalized on catalogue approval.",
    },
    fast_create_meta: {
      source: "fast_create",
      is_catalogue_ready: false,
      is_active: true,
    },
  };
}

/**
 * Reviewed pack content in an explicit unit (pcs, g or kg). A weight stays a weight and a piece
 * count stays a piece count — never converted into each other.
 */
export function verifiedFastCreateContentQuantity(
  saleType: SaleType | undefined,
  patch: Record<string, unknown> | undefined,
): FastCreateContentQuantity | null {
  const unitRaw = patch?.qty_content_uom;
  const unit = unitRaw === "g" || unitRaw === "kg" ? unitRaw : "pcs";
  if (unit === "pcs") return verifiedFastCreatePieceQuantity(saleType, patch?.pcs_per_pack);
  if (!saleType || !getSaleTypeRequirements(saleType).requiresQtyPerPack) return null;
  if (!validFastCreatePackQuantity(patch?.qty_per_pack, unit)) {
    throw new Error("Enter a positive pack weight before submitting.");
  }
  return { value: Number(patch?.qty_per_pack), unit };
}

/**
 * Canonical Fast Create save — always submits a governed catalogue_product_drafts candidate.
 * Never writes master `products` directly; approval/publication remain in ApprovalInbox.
 */
export async function saveFastCreateProduct(
  input: FastCreateSaveInput,
): Promise<FastCreateSaveResult> {
  const contentQuantity = verifiedFastCreateContentQuantity(input.saleType, input.extraFormPatch);
  if (isWeightBasedFastCreateCategory(input.categoryKey) && contentQuantity?.unit === "pcs") {
    throw new Error("Nuts and dragees require pack content in grams or kilograms.");
  }
  const form: Record<string, unknown> = {
    ...input.suggestions.formPatch,
    ...(input.extraFormPatch ?? {}),
    hero_image_url: null,
    image_url: null,
    is_active: true,
    is_catalogue_ready: false,
  };

  if (!form.product_name || !form.category) {
    throw new Error("Product name and category are required.");
  }

  const canWriteDirectly = await canWriteProductsDirectly(input.roles);
  const isContributor =
    input.roles.includes("catalogue_contributor") || (await isCatalogueContributor());
  assertMobileProductCreateSaveAllowed({
    productName: String(form.product_name),
    roles: input.roles,
    canWriteDirectly,
    isContributor,
    suggestions: input.suggestions,
    saleType: input.saleType,
  });

  if (!form.product_class && input.saleType) {
    form.product_class = productClassForSaleType(input.saleType);
  }
  if (!form.product_class) form.product_class = "bulk_loose_product";
  if (!form.main_department) form.main_department = "ready_goods_store";

  const skuResult = await requireFastCreateSku(
    input.categoryKey,
    input.resolvedSku ?? (form.sku as string | null),
    (input.extraFormPatch?.packaging_code as string | null) ?? null,
  );
  form.sku = skuResult.sku;
  form.division_code = skuResult.codes.division_code;
  form.category_code = skuResult.codes.category_code;
  form.subcategory_code = skuResult.codes.subcategory_code;
  form.packaging_code = skuResult.codes.packaging_code;

  const safeForm = stripUnapprovedComplianceFields(
    form,
    input.roles,
    {},
    input.suggestions.complianceFieldMeta ?? {},
  );

  const intakeBarcode = readIntakeBarcode(input.extraFormPatch);
  await assertNoBlockingProductCollisions({
    sku: skuResult.sku,
    barcode: intakeBarcode,
  });

  const groupedPayload = withProductBuilder(
    withReviewedIntakeBarcode(
      buildFastCreateGroupedDraftPayload(
        safeForm,
        null,
        input.suggestions,
        skuResult,
        contentQuantity,
      ),
      intakeBarcode,
    ),
    input.productBuilder,
  );

  try {
    const draftRes = await submitFastCreateProductDraft(groupedPayload, "create", null);
    return {
      draft: true,
      draftId: draftRes.draftId,
      alreadyPending: draftRes.alreadyPending,
    };
  } catch (error) {
    throw new Error(error instanceof Error ? error.message : "Product draft submit failed");
  }
}
