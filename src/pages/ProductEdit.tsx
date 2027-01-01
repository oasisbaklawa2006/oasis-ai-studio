import { AlertTriangle } from "lucide-react";
import type { ReactNode } from "react";
import {
  lazy,
  Suspense,
  startTransition,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { AliasManager } from "@/components/AliasManager";
import { BomBuilder } from "@/components/BomBuilder";
import { CatalogueWriteModeBanner } from "@/components/CatalogueWriteModeBanner";
import { ChannelMoqRules } from "@/components/ChannelMoqRules";
import { ChannelPricingRules } from "@/components/ChannelPricingRules";
import { CreatableSelect } from "@/components/CreatableSelect";
import { DraftReceiptActions } from "@/components/DraftReceiptActions";
import { HelpTip } from "@/components/HelpTip";
import { LabelReadinessPanel } from "@/components/LabelReadinessPanel";
import { PageHeader } from "@/components/PageHeader";
import { ProductMediaUploader } from "@/components/ProductMediaUploader";
import { ProductReadinessStrip } from "@/components/ProductReadinessStrip";
import { PaVisualSopPanel } from "@/components/paVisualSop/PaVisualSopPanel";
import { ProductBuilderPanel } from "@/components/productBuilder/ProductBuilderPanel";
import { ReadinessBar } from "@/components/ReadinessBar";
import { SkuBuilder } from "@/components/SkuBuilder";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/contexts/AuthContext";
import { appendLiveLegalFieldsToContributorCompliance } from "@/features/catalogueDrafts/catalogueProductDraftApproval";
import {
  loadProductDraftPayload,
  submitCatalogueDraft,
} from "@/features/catalogueDrafts/draftService";
import {
  clearFastCreateDraft,
  fastCreateFormPatchFromDraft,
  loadFastCreateDraft,
} from "@/features/fastCreate/fastCreateDraft";
import { mediaAssetsFromSources } from "@/features/mediaReadiness/mediaAssetsFromForm";
import {
  catalogueReadyBlockedMessage,
  evaluateCatalogueReadyGate,
  gateCatalogueReadyByAuthority,
  type PackagingTaxonomyAuthority,
  packagingAuthorityFromRulesResult,
} from "@/features/productAuthority/catalogueReadyGate";
import { editorBlockerTarget } from "@/features/productAuthority/editorBlockerTargets";
import {
  fullEditorContentQuantity,
  fullEditorDraftContentPacking,
  fullEditorQuantityPatch,
  fullEditorWeightPatch,
} from "@/features/productAuthority/fullEditorContentQuantity";
import {
  formPackMoqBridgeFromForm,
  getPrimaryPackPreview,
  moqIncrementUomMismatch,
  patchMoqUomsOnPackUomChange,
  primaryPackUomMismatchWarning,
  syncMoqIncrementUomPatch,
  validateMoqAgainstPrimaryPacking,
} from "@/features/productAuthority/fullEditorPackMoqBridge";
import { computeLabelReadiness } from "@/features/productAuthority/labelReadiness";
import { evaluatePackagingLabelReadiness } from "@/features/productAuthority/packagingLabelReadinessCanonical";
import { resolvePricing } from "@/features/productAuthority/pricingAuthority";
import { saleTypeFromForm } from "@/features/productAuthority/saleType";
import { cartonCountForPack } from "@/features/productBuilder/archetypes";
import {
  type BuilderDraftInputs,
  readBuilderDraft,
  serializeBuilderDraft,
} from "@/features/productBuilder/draftPacking";
import { ProductTruthTabSkeleton } from "@/features/productTruth/ProductTruthTabSkeleton";
import {
  palletMetadataDraftBlockReason,
  validatePalletMetadata,
} from "@/features/productTruth/palletMetadataAuthority";
import { supabase } from "@/integrations/supabase/client";
import { COMPANY_IDENTITY, withCompanyLabelDefaults } from "@/lib/companyIdentity";
import { fetchActiveSkuCodeRules } from "@/lib/skuCodeRules";
import { canWriteProductsDirectly, isCatalogueContributor } from "@/shared/auth/centralPermissions";

const ProductTruthAdminSection = lazy(() =>
  import("@/features/productTruth/ProductTruthAdminSection").then((m) => ({
    default: m.ProductTruthAdminSection,
  })),
);

import { AuthorityStatusBadges } from "@/components/catalogueAuthority/AuthorityStatusBadges";
import {
  ComplianceAiPanel,
  trackManualComplianceEdit,
} from "@/features/compliance/ComplianceAiPanel";
import { HERO_STUDIO_CAPTURE_CONTRACT } from "@/features/mediaReadiness/heroStudioCaptureContract";
import type { ProductMediaRow } from "@/features/mediaReadiness/mediaAssetsFromForm";
import {
  repairDirectMasterMediaRows,
  syncProductMediaAuthority,
} from "@/features/mediaReadiness/mediaAuthorityContract";
import {
  isTestingMediaGovernance,
  labelStatusInfoLine,
  mediaGovernanceStatusLine,
} from "@/features/mediaReadiness/mediaGovernanceDisplay";
import type { PaVisualSopPayload } from "@/features/paVisualSop/paVisualSopBridge";
import { cartonCbm } from "@/features/productAuthority/cartonDimensions";
import { applyCategorySelection } from "@/features/productAuthority/categorySelection";
import {
  fullEditorFormDraftKey,
  fullEditorTabStorageKey,
  resolveFullEditorIdentity,
  resolveFullEditorSavePath,
  resolveFullEditorTabState,
} from "@/features/productAuthority/fullEditorArchitecture";
import { composeOperationalNotesEmbeds } from "@/features/productAuthority/operationalNotesCompose";
import { derivePackDefaults, fillBlankOnly } from "@/features/productAuthority/packDefaults";
import { ProductVariantHierarchyPanel } from "@/features/productAuthority/panels/ProductVariantHierarchyPanel";
import { ProductVariantRelationshipEditor } from "@/features/productAuthority/panels/ProductVariantRelationshipEditor";
import { addPendingClassification } from "@/features/productAuthority/pendingClassification";
import { isProductSaveShortcut } from "@/features/productAuthority/productEditorKeyboard";
import { validateProductEditStep } from "@/features/productAuthority/productEditStepValidation";
import {
  isAdvancedProductEditTab,
  type ProductEditTab,
  resolveProductEditTab,
} from "@/features/productAuthority/productEditTabs";
import {
  applyFamilyChoice,
  familyByKey,
  familyOptions,
  type ProductFamilyKey,
  resolveDisplayFamilyKey,
} from "@/features/productAuthority/productFamilies";
import { subscribeToProductMediaAuthority } from "@/features/productAuthority/productMediaMutationAuthority";
import {
  buildDimensionsText,
  dbRowToProductForm,
  formatProductSaveError,
  productSaveValidationMessage,
  validateProductSavePayload,
} from "@/features/productAuthority/productSchemaAdapter";
import { assertVariantHierarchySaveAllowed } from "@/features/productAuthority/productVariantHierarchyCanonical";
import { computeReadinessLanes } from "@/features/productAuthority/readinessStrip";
import { isCurrentAsyncRequest, shouldFetchById } from "@/features/productAuthority/requestRace";
import {
  changedPriceForm,
  formWithUnsentPrices,
  priceEntryError,
  skuSaveBlockReason,
  updateProductSafely,
} from "@/features/productAuthority/safeProductSave";
import { deriveCbmFromCm } from "@/features/productAuthority/shippingDimensions";
import { syncChannelPricingFromForm } from "@/features/productAuthority/syncChannelPricingFromForm";
import {
  buildConversionNote,
  composeConversionNote,
  reciprocalConflict,
  reciprocalPatch,
} from "@/features/productAuthority/unitConversion";
import { useProductAuthorityHydration } from "@/features/productAuthority/useProductAuthorityHydration";
import { useProductEditorIdentityReset } from "@/features/productAuthority/useProductEditorIdentityReset";
import { useProductEditorLocalDraft } from "@/features/productAuthority/useProductEditorLocalDraft";
import { useSaveRequestOwner } from "@/features/productAuthority/useSaveRequestOwner";
import { useTaxonomy } from "@/features/productAuthority/useTaxonomy";
import { useTaxonomyRequestOwner } from "@/features/productAuthority/useTaxonomyRequestOwner";
import { applyCreationBaselineDefaults } from "@/features/productDefaults/applyDefaults";
import { ProductActionsMenu } from "@/features/productGovernance/ProductActionsMenu";
import { assertNoBlockingProductCollisions } from "@/features/productGovernance/productDuplicateContract";
import { ProductJourneyActions } from "@/features/productJourney/ProductJourneyActions";
import {
  type MoqRuleRow,
  mapMoqRules,
  mapPricingRules,
  type PricingRuleRow,
} from "@/features/productTruth/channelAuthorityMappers";
import { productEditDirectProductsRow } from "@/features/productTruth/productEditFactualCompositionPersistence";
import {
  factualCompositionDraftPayload,
  factualCompositionSaveValidation,
} from "@/features/productTruth/productFactualCompositionCanonical";
import type { ChannelMoqRule, ChannelPriceRecord } from "@/features/productTruth/types";
import { buildProductReadinessSnapshot } from "@/features/readiness/productReadinessSnapshot";
import {
  COMPLIANCE_SENSITIVE_FIELDS,
  type ComplianceFieldMetaMap,
  type ComplianceSensitiveField,
  stripUnapprovedComplianceFields,
} from "@/lib/compliance/aiComplianceSafety";
import { resolveProductHeroUrl } from "@/lib/productImage";
import { canApproveComplianceFields, createManualFieldMeta } from "@/shared/ai/complianceApproval";
import {
  buildComplianceMetaFromSavedProduct,
  isPersistedComplianceApproved,
} from "@/shared/ai/compliancePersistence";

const MAIN_DEPARTMENTS = [
  { v: "ready_goods_store", label: "Ready Goods Store" },
  { v: "packing_assembly", label: "Packing & Assembly Store" },
  { v: "third_party_goods_store", label: "Third Party Goods Store" },
];

const PRODUCTION_DEPARTMENTS = [
  { v: "arabic_sweets", label: "Arabic Sweets Department" },
  { v: "dragees", label: "Dragees Department" },
  { v: "fusion_sweets", label: "Fusion Sweets Department" },
  { v: "chocolates_confectionery", label: "Chocolate Department" },
  { v: "seasoned_nuts_mixes", label: "Seasoned Nuts & Mixes Department" },
  { v: "bakery", label: "Bakery Department" },
  { v: "dates", label: "Dates Department" },
  { v: "semi_prepared", label: "Semi-Prepared Department" },
];

const UOM_OPTIONS = [
  "kg",
  "grams",
  "pcs",
  "box",
  "carton",
  "tray",
  "pack",
  "litre",
  "ml",
  "bundle",
  "basket",
  "jar",
  "packet",
  "tub",
];

const PRIMARY_PACK_TYPES = [
  { v: "Carton", label: "Carton" },
  { v: "Box", label: "Box" },
  { v: "Tray", label: "Tray" },
  { v: "Basket", label: "Basket" },
  { v: "Jar", label: "Jar" },
  { v: "Packet", label: "Packet" },
  { v: "Tub", label: "Tub" },
  { v: "NA", label: "NA" },
];

const PACK_UOM_OPTIONS = ["carton", "box", "tray", "basket", "jar", "packet", "tub", "pack", "pcs"];

const CONTENT_UOM_OPTIONS = ["pcs", "kg", "grams", "ml", "litre"];

const MOQ_RULE_TYPES = [
  { v: "not_applicable", label: "Not applicable" },
  { v: "fixed_min", label: "Fixed minimum" },
  { v: "carton_based", label: "Carton based" },
  { v: "master_carton_based", label: "Master carton based" },
  { v: "private_label", label: "Private label" },
  { v: "quotation", label: "Quotation only" },
];

const DEFAULT_CAUTION =
  "Customisation must be confirmed in writing before production. Changes after approval may affect cost, timeline, and dispatch date.";

interface ProductTypeProfile {
  label: string;
  showPrivateLabel: boolean;
  showCustomization: boolean;
  showHamperBom: boolean;
}

const PRODUCT_TYPE_PROFILES: Record<string, ProductTypeProfile> = {
  loose_bulk_material: {
    label: "Loose / Bulk Material",
    showPrivateLabel: false,
    showCustomization: false,
    showHamperBom: false,
  },
  prepacked_ready_packs: {
    label: "Prepacked Products / Ready Packs",
    showPrivateLabel: true,
    showCustomization: false,
    showHamperBom: false,
  },
  premium_gift_packs: {
    label: "Premium Gift Packs",
    showPrivateLabel: false,
    showCustomization: true,
    showHamperBom: true,
  },
  hamper_assorted_gift_pack: {
    label: "Hamper / Assorted Gift Pack",
    showPrivateLabel: false,
    showCustomization: true,
    showHamperBom: true,
  },
  semi_prepared_frozen_bake_and_serve: {
    label: "Semi-prepared / Frozen / Bake-and-Serve Products",
    showPrivateLabel: false,
    showCustomization: false,
    showHamperBom: false,
  },
  packaging_decoration_material: {
    label: "Packaging / Decoration Material",
    showPrivateLabel: false,
    showCustomization: false,
    showHamperBom: false,
  },
};

const CUSTOMIZATION_TYPES = [
  "logo printing",
  "name personalization",
  "message card",
  "sleeve",
  "ribbon",
  "custom box",
  "custom tray",
  "product assortment",
  "corporate branding",
  "wedding branding",
  "other",
];

const empty: Record<string, unknown> = {
  product_name: "",
  short_name: "",
  category: "",
  subcategory: "",
  product_type: "",
  description: "",
  short_description: "",
  pack_size: "",
  net_weight_g: "",
  gross_weight_g: "",
  shelf_life_days: "",
  storage_instructions: "",
  hsn_code: "",
  gst_rate: "",
  mrp: "",
  b2b_price: "",
  export_price: "",
  currency: "INR",
  moq_text: "",
  lead_time_days: "",
  carton_logic: "",
  hero_image_url: "",
  is_active: true,
  is_catalogue_ready: false,
  sku: null,
  sku_locked: true,
  division_code: null,
  category_code: null,
  subcategory_code: null,
  packaging_code: null,
  legacy_sku: null,

  product_class: "",
  main_department: "",
  production_department: "",
  primary_uom: "",
  b2b_uom: "",
  retail_uom: "",
  price_basis: "",
  b2b_price_basis: "",
  retail_price_basis: "",
  unit_conversion_note: "",
  pieces_per_kg: "",
  approximate_piece_weight_g: "",

  primary_pack_type: "",
  primary_pack_uom: "",
  qty_per_pack: "",
  qty_content_uom: "",
  pcs_per_pack: "",

  moq_rule_type: "",
  moq_value: "",
  moq_uom: "",
  increment_value: "",
  increment_uom: "",
  dispatch_min_qty: "",
  dispatch_min_uom: "",
  packs_per_master_carton: "",
  fixed_carton_required: false,
  carton_qty: "",
  carton_uom: "",
  master_carton_qty: "",
  master_carton_uom: "",
  cartons_per_pallet: "",
  master_cartons_per_pallet: "",
  pallet_uom: "",
  dimension_l_cm: "",
  dimension_w_cm: "",
  dimension_h_cm: "",
  material_type: "",
  color_finish_notes: "",
  private_label_allowed: false,
  private_label_moq: "",
  private_label_moq_uom: "",
  private_label_cost_per_unit: "",
  private_label_upfront_cost: "",
  customization_allowed: false,
  customization_note: "",
  customization_caution: "",
  customization_types: [],
  bom_required: false,
  pricing_notes: "",
  operational_notes: "",
  pa_visual_sop: null,
  frozen_shelf_life_days: "",
  post_processing_shelf_life_days: "",
  temperature_requirement: "",
  thawing_instruction: "",

  ingredients: "",
  allergen_warnings: "",
  nutritional_info: "",
  nutrition_facts: "",
  country_of_origin: "",
  fssai_licence_number: "",
  label_manufacturer_details: "",
  dimensions: "",
  material: "",
  product_family: "",
};

const NUMERIC_FIELDS = [
  "net_weight_g",
  "gross_weight_g",
  "shelf_life_days",
  "gst_rate",
  "mrp",
  "b2b_price",
  "export_price",
  "pieces_per_kg",
  "approximate_piece_weight_g",
  "qty_per_pack",
  "pcs_per_pack",
  "moq_value",
  "lead_time_days",
  "increment_value",
  "carton_qty",
  "master_carton_qty",
  "cartons_per_pallet",
  "master_cartons_per_pallet",
  "dimension_l_cm",
  "dimension_w_cm",
  "dimension_h_cm",
  "private_label_moq",
  "private_label_cost_per_unit",
  "private_label_upfront_cost",
  "frozen_shelf_life_days",
  "post_processing_shelf_life_days",
];

const Field = ({
  label,
  hint,
  target,
  help,
  children,
}: {
  label: string;
  hint?: string;
  target?: string;
  help?: string;
  children: ReactNode;
}) => (
  <div className="space-y-1" id={target} tabIndex={target ? -1 : undefined}>
    <div className="flex items-center gap-1">
      <Label className="text-xs">{label}</Label>
      {help && <HelpTip text={help} label={label} />}
    </div>
    {children}
    {hint && <div className="text-xs text-muted-foreground">{hint}</div>}
  </div>
);

type SelectOption = string | { v: string; label: string };

const Select = ({
  label,
  value,
  onChange,
  options,
  placeholder,
}: {
  label: string;
  value: string | null | undefined;
  onChange: (value: string) => void;
  options: SelectOption[];
  placeholder?: string;
}) => (
  <select
    aria-label={label}
    className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
    value={value ?? ""}
    onChange={(e) => onChange(e.target.value)}
  >
    <option value="">{placeholder ?? "— Select —"}</option>
    {options.map((o) =>
      typeof o === "string" ? (
        <option key={o} value={o}>
          {o}
        </option>
      ) : (
        <option key={o.v} value={o.v}>
          {o.label}
        </option>
      ),
    )}
  </select>
);

const TAB_TRIGGER_CLASS =
  "rounded-none border-b-2 border-transparent data-[state=active]:border-accent data-[state=active]:bg-transparent data-[state=active]:shadow-none px-3 py-2 luxe-sub data-[state=active]:text-foreground";

const normaliseOptions = (options: SelectOption[]) =>
  options.map((o) => (typeof o === "string" ? { v: o, label: o } : o));

/**
 * Single reusable governed dropdown (`CreatableSelect`) for the editor.
 * `strict` fields map to a Postgres CHECK/enum: "+ Add New" never writes the label to the column;
 * it records a pending-review entry and keeps the current approved value.
 */
const GovSelect = ({
  ariaLabel,
  value,
  options,
  onPick,
  onPending,
  strict = false,
  placeholder,
  normalize,
  id,
}: {
  ariaLabel: string;
  value: string | null | undefined;
  options: SelectOption[];
  onPick: (value: string) => void;
  onPending?: (label: string) => void;
  strict?: boolean;
  placeholder?: string;
  normalize?: (label: string) => string;
  id?: string;
}) => {
  const base = normaliseOptions(options);
  const current = String(value ?? "");
  const all =
    current && !base.some((o) => o.v === current)
      ? [...base, { v: current, label: current }]
      : base;
  return (
    <CreatableSelect
      id={id}
      ariaLabel={ariaLabel}
      value={current}
      options={all}
      placeholder={placeholder ?? "— Select —"}
      persistKey={strict ? undefined : /UOM/i.test(ariaLabel) ? "uom" : ariaLabel}
      addHint={
        strict
          ? "This field only accepts approved values. A new label is sent for admin review and your current choice is kept."
          : undefined
      }
      onChange={(v) => onPick(v)}
      onCreate={(label) => {
        if (strict) {
          onPending?.(label);
          toast.info(`“${label}” sent for review. Pick the closest approved option for now.`);
          return null;
        }
        const v = normalize ? normalize(label) : label;
        return { v, label: v };
      }}
    />
  );
};

const cleanText = (value: unknown) =>
  String(value ?? "")
    .trim()
    .toLowerCase();

const primaryPackTypeToUom = (type: string) => {
  switch (type) {
    case "Carton":
      return "carton";
    case "Box":
      return "box";
    case "Tray":
      return "tray";
    case "Basket":
      return "basket";
    case "Jar":
      return "jar";
    case "Packet":
      return "packet";
    case "Tub":
      return "tub";
    case "NA":
      return "";
    default:
      return "";
  }
};

const normalizeMainDepartment = (data: Record<string, unknown>) => {
  const dept = cleanText(data?.department);
  const prod = cleanText(data?.production_department);
  const cat = cleanText(data?.category);
  const sub = cleanText(data?.sub_category);
  const family = cleanText(data?.product_family);
  const name = cleanText(data?.name);

  const combined = `${dept} ${prod} ${cat} ${sub} ${family} ${name}`;

  const isPackagingMaterial =
    dept.includes("packing material") ||
    prod.includes("3rd party") ||
    prod.includes("third party") ||
    cat.includes("packaging & decoration") ||
    sub.includes("packaging accessories") ||
    sub.includes("goldware") ||
    sub.includes("tray") ||
    sub.includes("trays") ||
    sub.includes("basket") ||
    sub.includes("baskets") ||
    combined.includes("packing material");

  if (isPackagingMaterial) {
    return "third_party_goods_store";
  }

  const isReadyPackOrGift =
    cat.includes("ready packs") ||
    cat.includes("premium gift") ||
    cat.includes("gifts & hampers") ||
    sub === "gifts" ||
    sub.includes("gift") ||
    sub.includes("hamper") ||
    name.includes("hamper") ||
    name.includes("gift");

  if (isReadyPackOrGift) {
    return "packing_assembly";
  }

  const isNonBulkPackagingAssembly =
    dept.includes("packaging assembly") &&
    !cat.includes("bulk sweets") &&
    !sub.includes("dates") &&
    !sub.includes("dragees") &&
    !sub.includes("baklawa") &&
    !sub.includes("fusion") &&
    !sub.includes("nuts") &&
    !sub.includes("chocolates");

  if (isNonBulkPackagingAssembly) {
    return "packing_assembly";
  }

  return "ready_goods_store";
};

const normalizeProductionDepartment = (data: Record<string, unknown>) => {
  const mainDepartment = normalizeMainDepartment(data);

  if (mainDepartment !== "ready_goods_store") {
    return "";
  }

  const dept = cleanText(data?.department);
  const prod = cleanText(data?.production_department);
  const cat = cleanText(data?.category);
  const sub = cleanText(data?.sub_category);
  const name = cleanText(data?.name);

  if (
    sub.includes("dragee") ||
    sub.includes("dragees") ||
    prod.includes("dragee") ||
    prod.includes("dragees") ||
    name.includes("dragee") ||
    name.includes("dragees")
  ) {
    return "dragees";
  }

  if (
    sub.includes("fusion ball") ||
    sub.includes("fusion bite") ||
    prod.includes("fusion sweets") ||
    dept.includes("fusion sweets") ||
    cat.includes("fusion") ||
    sub.includes("fusion")
  ) {
    return "fusion_sweets";
  }

  if (
    sub.includes("dates") ||
    sub.includes("date") ||
    name.includes("chocodate") ||
    name.includes("chocodates") ||
    name.includes("khajoor") ||
    name.includes("tamaar") ||
    name.includes("tamoor") ||
    name.includes("tammar")
  ) {
    return "chocolates_confectionery";
  }

  if (
    sub.includes("baklawa") ||
    sub.includes("kadayif") ||
    sub.includes("kunafa") ||
    dept.includes("arabic sweets") ||
    prod.includes("arabic sweets")
  ) {
    return "arabic_sweets";
  }

  if (
    dept.includes("nuts roasting") ||
    prod.includes("seasoned nuts") ||
    sub.includes("nuts") ||
    name.includes("nuts")
  ) {
    return "seasoned_nuts_mixes";
  }

  if (
    dept.includes("confectionery") ||
    dept.includes("chocolate") ||
    prod.includes("chocolate") ||
    sub.includes("chocolate") ||
    sub.includes("chocolates") ||
    name.includes("chocolate") ||
    name.includes("toffee")
  ) {
    return "chocolates_confectionery";
  }

  if (
    dept.includes("bakery") ||
    prod.includes("bakery") ||
    cat.includes("bakery") ||
    name.includes("cake") ||
    name.includes("cookie") ||
    name.includes("biscuit")
  ) {
    return "bakery";
  }

  return "";
};

const inferProductClass = (data: Record<string, unknown>) => {
  const text = [
    data?.product_family,
    data?.category,
    data?.sub_category,
    data?.name,
    data?.pack_size,
    data?.carton_type,
    data?.storage_type,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();

  if (text.includes("frozen") || text.includes("semi")) return "semi_prepared_frozen";
  if (text.includes("hamper") || text.includes("gift")) return "gift_hamper";
  if (text.includes("packaging & decoration")) return "packaging_decoration_material";
  if (text.includes("ready packs") || text.includes("pack")) return "ready_pack";

  return "bulk_loose_product";
};

/** The part of a stored conversion note that is NOT the auto-generated text. */
const specialConversionInstructions = (stored: string, auto: string): string => {
  const note = stored.trim();
  if (!note) return "";
  if (auto && note === auto) return "";
  if (auto && note.startsWith(`${auto} — `)) return note.slice(auto.length + 3);
  return note;
};

// Explicit return type — without it, TS infers the return type from only the spread's
// explicit overrides and silently drops dbRowToProductForm's Record<string, unknown>
// shape, so later reads of e.g. loaded.product_name fail to typecheck.
const dbProductToForm = (data: Record<string, unknown>): Record<string, unknown> => {
  const loaded = dbRowToProductForm(data, empty);
  const mainDepartment = loaded.main_department || normalizeMainDepartment(data);
  const merged = {
    ...loaded,
    main_department: mainDepartment,
    production_department:
      mainDepartment === "ready_goods_store"
        ? loaded.production_department || normalizeProductionDepartment(data)
        : "",
    product_class: loaded.product_class || inferProductClass(data),
    bom_required: mainDepartment === "packing_assembly" ? true : !!loaded.bom_required,
    unit_conversion_special: specialConversionInstructions(
      String(loaded.unit_conversion_note ?? ""),
      buildConversionNote(loaded),
    ),
  };
  return { ...merged, ...syncMoqIncrementUomPatch(merged) };
};

const pickComplianceBaseline = (form: Record<string, unknown>) => {
  const baseline: Record<string, unknown> = {};
  for (const field of COMPLIANCE_SENSITIVE_FIELDS) {
    baseline[field] = form[field] ?? null;
  }
  return baseline;
};

const ProductEdit = () => {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const duplicateFrom = searchParams.get("duplicateFrom");
  const savedBuilderDraftId = searchParams.get("builderDraft");
  const [savedBuilderDraft, setSavedBuilderDraft] = useState<{
    id: string;
    inputs?: BuilderDraftInputs;
    unavailable?: boolean;
  } | null>(null);
  useEffect(() => {
    if (!savedBuilderDraftId) return;
    let current = true;
    void loadProductDraftPayload(savedBuilderDraftId).then(
      (payload) => {
        if (current)
          setSavedBuilderDraft({ id: savedBuilderDraftId, inputs: readBuilderDraft(payload) });
      },
      () => {
        if (current) setSavedBuilderDraft({ id: savedBuilderDraftId, unavailable: true });
      },
    );
    return () => {
      current = false;
    };
  }, [savedBuilderDraftId]);
  const editorIdentity = resolveFullEditorIdentity(id);
  const isNew = editorIdentity.kind === "create";
  const savedProductId = editorIdentity.kind === "edit" ? editorIdentity.productId : "";
  const nav = useNavigate();
  const builderDraftInputs = useRef<{
    editorId: string | undefined;
    family: string;
    inputs: BuilderDraftInputs;
  } | null>(null);
  const { roles } = useAuth();

  const canOverride = roles.includes("owner") || roles.includes("admin");
  const authContextContributor = roles.includes("catalogue_contributor");

  // `form` is a large, heterogeneous bag of ~100 dynamically-keyed fields (strings, numbers,
  // booleans, arrays) read and written throughout this file via direct dot-access against
  // concrete JSX prop types (string/boolean inputs, etc). Typing it as Record<string, unknown>
  // would require a cast or narrowing at every one of those call sites for no behavior change —
  // out of scope for this lint-only cleanup.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [form, setForm] = useState<any>(empty);
  const [loading, setLoading] = useState(false);
  // Distinct from `loading` (which drives the "Saving…" save-button label) — this only
  // tracks the initial product-row fetch, so Save stays disabled during that window
  // without the button claiming a save is in progress (Defect 2).
  const [productFetchPending, setProductFetchPending] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  // Id whose row fetch failed. The editor shows an error state for it instead of a blank form.
  const [failedLoadId, setFailedLoadId] = useState<string | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [unsentPrices, setUnsentPrices] = useState<{
    id: string;
    message: string;
    kept: boolean;
  } | null>(null);
  const [rpcContributorRole, setRpcContributorRole] = useState(false);
  const [languageTermsRefreshKey, setLanguageTermsRefreshKey] = useState(0);

  const tabKey = fullEditorTabStorageKey(id);
  // ?tab= lets another page (e.g. Catalogue Product AI Studio's missing-field deep-link) open
  // this product directly on the section that owns a given field. Once mounted, navigation
  // within this page still goes through setTab/localStorage as before, so it never fights the
  // operator's own tab clicks.
  const rawDeepLinkTab = searchParams.get("tab");
  const tabState = resolveFullEditorTabState({
    rawDeepLinkTab,
    persistedTab: (() => {
      try {
        return localStorage.getItem(tabKey);
      } catch {
        return null;
      }
    })(),
    locationKey: location.key,
    appliedLocationKey: "",
  });
  const [tab, setTab] = useState<string>(() => tabState.initialTab);
  const [showAdvancedTabs, setShowAdvancedTabs] = useState(() =>
    isAdvancedProductEditTab(tabState.initialTab),
  );

  const [focusRequest, setFocusRequest] = useState<{ tab: string; field: string } | null>(null);

  useEffect(() => {
    if (!focusRequest || tab !== focusRequest.tab) return;
    const target = document.getElementById(focusRequest.field);
    if (target) {
      // Prefer the edit control; help buttons come first in the DOM but are never the target.
      const input =
        target.querySelector<HTMLElement>(
          'input:not([disabled]):not([type="hidden"]):not([type="file"]), select:not([disabled]), textarea:not([disabled]), [role="combobox"]:not([disabled])',
        ) ?? target.querySelector<HTMLElement>("button:not([disabled])");
      (input ?? target).focus();
    }
    setFocusRequest(null);
  }, [focusRequest, tab]);

  // Bugbot-caught (twice): the initializer above only seeds `tab` on first mount, so a later
  // `?tab=` was silently ignored when React Router re-renders this same component instance (no
  // remount) for a param-only navigation. `location.key` changes on every navigation, even to an
  // identical URL, so it reliably distinguishes "a fresh navigation happened" from "the operator
  // clicked a tab locally" (which never touches the router).
  const appliedLocationKeyRef = useRef<string>(location.key);
  useEffect(() => {
    const nextTabState = resolveFullEditorTabState({
      rawDeepLinkTab,
      persistedTab: null,
      locationKey: location.key,
      appliedLocationKey: appliedLocationKeyRef.current,
    });
    if (nextTabState.shouldApplyDeepLink && nextTabState.deepLinkTab) {
      setTab(nextTabState.deepLinkTab);
      if (isAdvancedProductEditTab(nextTabState.deepLinkTab)) setShowAdvancedTabs(true);
    }
    appliedLocationKeyRef.current = location.key;
  }, [location.key, rawDeepLinkTab]);

  useEffect(() => {
    if (tab !== "identity" || location.hash !== "#product-language-terms") return;
    document.getElementById("product-language-terms")?.scrollIntoView({
      behavior: "smooth",
      block: "start",
    });
  }, [tab, location.hash]);

  const [loadedId, setLoadedId] = useState<string | null>(null);
  const deepLinkFocus = searchParams.get("focus");
  // `?focus=<field id>` (from a Catalogue Studio next-action) jumps to that exact input once the
  // product has loaded and the owning tab is active.
  // biome-ignore lint/correctness/useExhaustiveDependencies: location.key re-triggers per navigation
  useEffect(() => {
    if (!deepLinkFocus || !/^[a-z0-9-]+$/.test(deepLinkFocus)) return;
    if (!isNew && loadedId !== savedProductId) return;
    setFocusRequest({ tab: resolveProductEditTab(rawDeepLinkTab), field: deepLinkFocus });
  }, [deepLinkFocus, location.key, loadedId, isNew, savedProductId, rawDeepLinkTab]);
  const [productMediaRows, setProductMediaRows] = useState<ProductMediaRow[]>([]);
  const [pricingRuleRows, setPricingRuleRows] = useState<PricingRuleRow[]>([]);
  const [moqRuleRows, setMoqRuleRows] = useState<MoqRuleRow[]>([]);
  const [channelPrices, setChannelPrices] = useState<ChannelPriceRecord[]>([]);
  const [channelMoqRules, setChannelMoqRules] = useState<ChannelMoqRule[]>([]);
  // `null` = the active packaging taxonomy (sku_code_rules where code_type = 'packaging')
  // hasn't loaded yet — the catalogue-ready gate must never treat that as "packaging
  // present" just because a form field is non-empty (Defect 1).
  const [packagingAuthority, setPackagingAuthority] = useState<PackagingTaxonomyAuthority | null>(
    null,
  );
  const [dirty, setDirty] = useState(false);
  const beginSaveRequest = useSaveRequestOwner(location.key);
  // Authority is ready only when this navigation's latest successful media AND
  // channel requests have completed. The hook protects same-product reload races.
  const authoritySessionKey = JSON.stringify([location.key, id ?? null]);
  const {
    authorityLoaded,
    isAuthorityHydratedNow,
    beginMediaRequest,
    completeMediaRequest,
    beginChannelRequest,
    completeChannelRequest,
  } = useProductAuthorityHydration(authoritySessionKey, isNew);
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset save UI for each navigation session, including return navigation.
  useLayoutEffect(() => {
    setLoading(false);
    setSubmitError(null);
  }, [location.key]);
  const complianceBaselineRef = useRef<Record<string, unknown>>({});
  const palletBaselineRef = useRef<{ id: string; form: Record<string, unknown> } | null>(null);
  const [complianceMetaMap, setComplianceMetaMap] = useState<ComplianceFieldMetaMap>({});
  const draftKey = fullEditorFormDraftKey(editorIdentity);

  // React Router can reuse this component across A -> B or A -> New.
  // Do not carry product-specific pricing, MOQ, media or ready state into a
  // different editor identity. Never reset on same-product tab navigation:
  // that would discard genuine unsaved edits.
  const editorProductIdentity = isNew ? "create" : `edit:${id ?? ""}`;
  useProductEditorIdentityReset(editorProductIdentity, () => {
    setLoadedId(null);
    setProductMediaRows([]);
    setPricingRuleRows([]);
    setMoqRuleRows([]);
    setChannelPrices([]);
    setChannelMoqRules([]);
    setForm(empty);
    setComplianceMetaMap({});
    complianceBaselineRef.current = {};
    setDirty(false);
    setSubmitError(null);
  });

  const isContributorMode = authContextContributor || rpcContributorRole;

  const setComplianceField = (field: ComplianceSensitiveField, value: unknown) => {
    if (canApproveComplianceFields(roles)) {
      setComplianceMetaMap((prev) => ({ ...prev, [field]: createManualFieldMeta() }));
    } else {
      trackManualComplianceEdit(field, setComplianceMetaMap, () => {});
    }
    set(field, value);
  };

  const complianceMetaPending = useMemo(
    () =>
      Object.values(complianceMetaMap).some(
        (m) => (m?.source === "ai_suggestion" || m?.source === "category_rule") && !m?.approved,
      ),
    [complianceMetaMap],
  );

  const complianceApproved = useMemo(
    () => isPersistedComplianceApproved(complianceMetaMap, complianceMetaPending),
    [complianceMetaMap, complianceMetaPending],
  );

  const primaryPackPreview = getPrimaryPackPreview(form);

  const primaryPackTypeNeedsUom =
    !!form.primary_pack_type && form.primary_pack_type !== "NA" && !form.primary_pack_uom;

  const qtyContentUomMissing = !!form.qty_per_pack && !form.qty_content_uom;

  const moqUomMismatch = moqIncrementUomMismatch(form);
  const moqPackingWarning = primaryPackUomMismatchWarning(form);

  const packMoqBridge = useMemo(
    () =>
      formPackMoqBridgeFromForm(
        form,
        (patch) => {
          setForm((f: Record<string, unknown>) => ({ ...f, ...patch }));
          setDirty(true);
        },
        {
          syncFromForm: isNew || isContributorMode,
          lockBuilderOrderMoq: isNew || isContributorMode,
          lockBuilderDispatch: isNew,
        },
      ),
    [form, isNew, isContributorMode],
  );

  // New Product must always seed from a blank identity, never from an edited
  // product's form captured on the preceding render. The create baseline runs
  // before duplicate-from and Fast Create draft handoff effects.
  useEffect(() => {
    if (!isNew) return;
    const next = applyCreationBaselineDefaults(empty);
    complianceBaselineRef.current = pickComplianceBaseline(next);
    setForm(next);
  }, [isNew]);

  useEffect(() => {
    if (!isNew || !duplicateFrom) return;
    let cancelled = false;

    void (async () => {
      const { data, error } = await supabase
        .from("products")
        .select("*")
        .eq("id", duplicateFrom)
        .single();

      if (cancelled) return;
      if (error || !data) {
        toast.error("Could not load product to duplicate");
        return;
      }

      const loaded = dbProductToForm(data);
      const duplicated = {
        ...loaded,
        id: undefined,
        sku: null,
        sku_locked: false,
        product_name: `${loaded.product_name || loaded.name || "Product"} (copy)`.trim(),
        is_catalogue_ready: false,
        label_status: "draft",
        archived_at: null,
        archived_by: null,
      };
      complianceBaselineRef.current = pickComplianceBaseline(duplicated);
      setComplianceMetaMap({});
      setForm(duplicated);
      setDirty(true);
      toast.success("Duplicated — assign a new SKU before saving");
    })();
    return () => {
      cancelled = true;
    };
  }, [isNew, duplicateFrom]);

  // Fast Create → Full Editor handoff: a saved Fast Create session draft pre-fills the
  // new-product form (name, category, sale-type class, packaging, prices, image, SKU)
  // so the operator is never asked for the same data twice.
  useEffect(() => {
    if (!isNew || duplicateFrom) return;
    const fastDraft = loadFastCreateDraft();
    const draftName = fastDraft?.productName;
    if (!fastDraft || typeof draftName !== "string" || !draftName.trim()) return;
    const patch = fastCreateFormPatchFromDraft(fastDraft);
    setForm((prev: Record<string, unknown>) => ({ ...prev, ...patch }));
    setDirty(true);
    toast.success("Pre-filled from your Fast Create draft.");
    // Consumed — keep session storage clean so a later fresh product doesn't inherit it.
    clearFastCreateDraft();
  }, [isNew, duplicateFrom]);

  useEffect(() => {
    let mounted = true;

    isCatalogueContributor()
      .then((value) => {
        if (mounted) setRpcContributorRole(!!value);
      })
      .catch((error) => {
        if (import.meta.env.DEV) {
          console.error("[ProductEdit] contributor role lookup failed:", error);
        }
      });

    return () => {
      mounted = false;
    };
  }, []);

  // Active packaging taxonomy — a shared, product-independent authority, so it's loaded
  // once per mount rather than per product id.
  useEffect(() => {
    let mounted = true;

    fetchActiveSkuCodeRules()
      .then((result) => {
        if (!mounted) return;
        // Log any advisory error regardless of outcome — fetchActiveSkuCodeRules() can
        // still return usable rules (via its fallback) alongside a non-null primary-query
        // error, which is worth surfacing even though the load itself succeeds.
        if (result.error && import.meta.env.DEV) {
          console.error("[ProductEdit] sku_code_rules load issue:", result.error);
        }
        const authority = packagingAuthorityFromRulesResult(result);
        if (authority) setPackagingAuthority(authority);
      })
      .catch((error) => {
        if (mounted && import.meta.env.DEV) {
          console.error("[ProductEdit] sku_code_rules load failed:", error);
        }
      });

    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(tabKey, tab);
    } catch {
      // Ignore write failures (e.g. private browsing / storage quota) — tab selection
      // persistence is best-effort only.
    }
  }, [tab, tabKey]);

  const readinessSnapshot = useMemo(() => {
    if (isNew || !id) return null;
    return buildProductReadinessSnapshot(
      { ...form, id },
      {
        productMediaRows,
        pricingRows: pricingRuleRows,
        moqRows: moqRuleRows,
      },
      { complianceApproved, complianceMetaPending },
    );
  }, [
    isNew,
    id,
    form,
    productMediaRows,
    pricingRuleRows,
    moqRuleRows,
    complianceApproved,
    complianceMetaPending,
  ]);

  // Deliberately separate from readinessSnapshot/catalogue readiness above — see
  // labelReadiness.ts docblock for why they must never be merged into one toggle.
  const labelReadiness = useMemo(
    () => computeLabelReadiness(form, { complianceMetaMap, roles }),
    [form, complianceMetaMap, roles],
  );

  const packagingLabelReadiness = useMemo(
    () =>
      evaluatePackagingLabelReadiness({
        form,
        saleType: saleTypeFromForm(form),
        packagingAuthority,
        mediaAssets: mediaAssetsFromSources({ form, productMediaRows }),
      }),
    [form, packagingAuthority, productMediaRows],
  );

  const pricedChannels = useMemo(
    () =>
      channelPrices
        .filter((p) => p.sellingPrice != null || p.mrp != null)
        .map((p) => String(p.channel ?? "").trim())
        .filter(Boolean),
    [channelPrices],
  );

  const moqScalars = useMemo(
    () => ({
      moq_rule_type: form.moq_rule_type,
      moq_value: form.moq_value === "" || form.moq_value == null ? null : Number(form.moq_value),
      moq_uom: form.moq_uom,
      moq_text: form.moq_text,
      increment_value:
        form.increment_value === "" || form.increment_value == null
          ? null
          : Number(form.increment_value),
      increment_uom: form.increment_uom,
      fixed_carton_required: form.fixed_carton_required,
      carton_qty:
        form.carton_qty === "" || form.carton_qty == null ? null : Number(form.carton_qty),
      carton_uom: form.carton_uom,
      master_carton_qty:
        form.master_carton_qty === "" || form.master_carton_qty == null
          ? null
          : Number(form.master_carton_qty),
      master_carton_uom: form.master_carton_uom,
      private_label_allowed: form.private_label_allowed,
      private_label_moq:
        form.private_label_moq === "" || form.private_label_moq == null
          ? null
          : Number(form.private_label_moq),
      private_label_moq_uom: form.private_label_moq_uom,
    }),
    [form],
  );

  const productLeadTimeDays = useMemo(() => {
    if (form.lead_time_days === "" || form.lead_time_days == null) return null;
    const n = Number(form.lead_time_days);
    return Number.isFinite(n) && n > 0 ? n : null;
  }, [form.lead_time_days]);

  // Hard gate for the Catalogue-ready toggle — Active stays separate and ungated. Used for
  // the visible blocker list and the save-time hard guard, both of which must treat "the
  // packaging taxonomy authority hasn't loaded" as a real, active blocker (default
  // behaviour) — the cost of a false block during that window is just a retry.
  const catalogueReadyGate = useMemo(
    () =>
      evaluateCatalogueReadyGate({
        sku: form.sku,
        saleType: saleTypeFromForm(form),
        pricing: resolvePricing(form, channelPrices),
        packagingCode: form.packaging_code,
        packagingAuthority,
        heroImageUrl: readinessSnapshot?.derivedHeroUrl ?? form.hero_image_url,
        truthScore: readinessSnapshot?.readiness.score ?? null,
        truthMaxScore: readinessSnapshot?.readiness.maxScore ?? null,
        moq: moqScalars,
        channelMoqRules,
        pricedChannels,
        productLeadTimeDays,
      }),
    [
      form,
      channelPrices,
      packagingAuthority,
      readinessSnapshot,
      moqScalars,
      channelMoqRules,
      pricedChannels,
      productLeadTimeDays,
    ],
  );

  // Save/toggle must never consult another product's cached pricing/MOQ rows
  // during a pending/failed authority load, even when the pure gate looks ready.
  // Existing products require both current-session media and channel fetches;
  // a newly created product is already initialized as hydrated.
  const catalogueReadySaveGate = useMemo(
    () => gateCatalogueReadyByAuthority(catalogueReadyGate, authorityLoaded),
    [catalogueReadyGate, authorityLoaded],
  );

  // Read the most recent committed render's save gate after asynchronous permission
  // and identity checks. The hook predicate closes synchronously on a new
  // media/pricing/MOQ load, even before React commits another render.
  const catalogueReadySaveGateRef = useRef(catalogueReadySaveGate);
  useLayoutEffect(() => {
    catalogueReadySaveGateRef.current = catalogueReadySaveGate;
  }, [catalogueReadySaveGate]);

  // Same evaluation, but with `ignorePendingPackagingAuthority: true` — used only by the
  // auto-clear effect below. A stalled/failed packaging taxonomy load must never block
  // clearing readiness for *other*, independently-confirmed blockers (bad SKU, missing
  // price, missing hero, ...); it must only suppress the specific packaging-related
  // uncertainty (Bugbot-caught regression: the effect previously held off entirely
  // whenever packagingAuthority was null, for any reason).
  const autoClearGate = useMemo(
    () =>
      evaluateCatalogueReadyGate({
        sku: form.sku,
        saleType: saleTypeFromForm(form),
        pricing: resolvePricing(form, channelPrices),
        packagingCode: form.packaging_code,
        packagingAuthority,
        heroImageUrl: readinessSnapshot?.derivedHeroUrl ?? form.hero_image_url,
        truthScore: readinessSnapshot?.readiness.score ?? null,
        truthMaxScore: readinessSnapshot?.readiness.maxScore ?? null,
        ignorePendingPackagingAuthority: true,
        moq: moqScalars,
        channelMoqRules,
        pricedChannels,
        productLeadTimeDays,
      }),
    [
      form,
      channelPrices,
      packagingAuthority,
      readinessSnapshot,
      moqScalars,
      channelMoqRules,
      pricedChannels,
      productLeadTimeDays,
    ],
  );

  // A product that was already catalogue-ready must not silently stay ready once it
  // develops a hard blocker (price removed, SKU invalidated, packaging cleared, etc.) —
  // recalculated on every relevant field change via the memo above. Auto-clear the local
  // flag and surface a visible warning rather than persisting a contradictory state.
  // Deliberately narrow deps: `autoClearGate` (whole object) and `set` are recreated every
  // render, so including them would re-run this effect on every render instead of only when
  // the specific tracked values change.
  // biome-ignore lint/correctness/useExhaustiveDependencies: see comment above.
  useEffect(() => {
    // Skip while channel pricing / product media are still hydrating for an existing
    // product — the gate would otherwise judge a genuinely-ready product against the
    // empty placeholder channelPrices/productMediaRows it starts render with and falsely
    // clear it (Bugbot-flagged regression on this same fix). Packaging taxonomy loading
    // state is handled inside autoClearGate itself, not here.
    if (!authorityLoaded) return;
    if (form.is_catalogue_ready && autoClearGate.allowed !== true) {
      set("is_catalogue_ready", false);
      toast.warning(
        `Catalogue-ready was turned off — ${catalogueReadyBlockedMessage(autoClearGate)}`,
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authorityLoaded, autoClearGate.allowed, form.is_catalogue_ready]);

  // Root-cause architectural fix (replacing ProductMediaUploader's onHeroChange/onMediaChange
  // callback props): reconciliation of a committed product-media mutation must never depend on
  // that component's own mount state. ProductMediaUploader's direct-write mutation paths (only
  // reachable once useCatalogueMediaWriteMode has already granted "direct" — the same authority
  // level applyMediaAuthority's own canWriteProductsDirectly gate below requires) now publish
  // their reconciled result to the shared productMediaMutationAuthority module themselves; this
  // page applies it directly to form/productMediaRows without re-deriving or re-checking role,
  // since the module already completed that as part of producing the result.
  useEffect(() => {
    return subscribeToProductMediaAuthority((result) => {
      if (!id || result.productId !== id) return;
      setForm((f: Record<string, unknown>) => ({
        ...f,
        media_status: result.mediaStatus,
        hero_image_url: result.heroUrl,
        image_url: result.heroUrl,
      }));
      setProductMediaRows(result.rows);
    });
  }, [id]);

  const applyMediaAuthority = async (
    productId: string,
    rows: ProductMediaRow[],
    opts?: { fallbackHeroUrl?: string | null; isCurrent?: () => boolean },
  ) => {
    if (opts?.isCurrent && !opts.isCurrent()) return;
    let authoritative = rows;
    if (await canWriteProductsDirectly(roles)) {
      if (opts?.isCurrent && !opts.isCurrent()) return;
      authoritative = await repairDirectMasterMediaRows(productId, rows);
      if (opts?.isCurrent && !opts.isCurrent()) return;
      try {
        const synced = await syncProductMediaAuthority(productId, authoritative, {
          fallbackHeroUrl: opts?.fallbackHeroUrl ?? resolveProductHeroUrl(form),
        });
        if (opts?.isCurrent && !opts.isCurrent()) return;
        setForm((f: Record<string, unknown>) => ({
          ...f,
          media_status: synced.media_status,
          hero_image_url: synced.hero_image_url,
          image_url: synced.hero_image_url,
        }));
      } catch (err) {
        if (import.meta.env.DEV) {
          console.warn("[ProductEdit] media authority sync failed:", err);
        }
      }
    }
    if (opts?.isCurrent && !opts.isCurrent()) return;
    setProductMediaRows(authoritative);
  };

  const loadProductMedia = async (
    productId: string,
    opts?: { fallbackHeroUrl?: string | null },
  ) => {
    const ownsMediaRequest = beginMediaRequest();
    if (!ownsMediaRequest()) return;
    const { data, error } = await supabase
      .from("product_media")
      .select("*")
      .eq("product_id", productId)
      .order("created_at", { ascending: false });
    if (!ownsMediaRequest()) return;
    if (error) {
      if (import.meta.env.DEV) {
        console.error("[ProductEdit] product_media load failed:", error.message);
      }
      return; // Do not report complete hydration after a failed media fetch.
    }
    await applyMediaAuthority(productId, data ?? [], { ...opts, isCurrent: ownsMediaRequest });
    completeMediaRequest(ownsMediaRequest);
  };

  // Explicit ordering isn't load-bearing for correctness anymore — resolvePricing() /
  // getChannelPrice() sort deterministically client-side regardless of arrival order — but
  // it keeps the raw rows presented to the rest of the app (ChannelPricingRules table,
  // Product Truth panels) in the same newest-first, stably-tie-broken order as the
  // authority selection itself (Defect 3).
  const orderedPricingRulesQuery = (productId: string) =>
    supabase
      .from("product_pricing_rules")
      .select("*")
      .eq("product_id", productId)
      .order("approved_at", { ascending: false, nullsFirst: false })
      .order("id", { ascending: true });

  const loadChannelAuthority = async (productId: string, isCurrent = () => true) => {
    const ownsLatestRequest = beginChannelRequest();
    // Guard *all* callers, including background reloads and newer same-product fetches.
    if (!ownsLatestRequest() || !isCurrent()) return;
    const [pricingRes, moqRes] = await Promise.all([
      orderedPricingRulesQuery(productId),
      supabase.from("product_moq_rules").select("*").eq("product_id", productId),
    ]);
    if (!ownsLatestRequest() || !isCurrent()) return;
    if (pricingRes.error && import.meta.env.DEV) {
      console.error("[ProductEdit] pricing rules load failed:", pricingRes.error.message);
    }
    if (moqRes.error && import.meta.env.DEV) {
      console.error("[ProductEdit] moq rules load failed:", moqRes.error.message);
    }
    // Failed authority must remain pending, never replace it with empty fallback rows.
    if (pricingRes.error || moqRes.error) return;
    setChannelPrices(mapPricingRules((pricingRes.data ?? []) as PricingRuleRow[]));
    setPricingRuleRows((pricingRes.data ?? []) as PricingRuleRow[]);
    setChannelMoqRules(mapMoqRules((moqRes.data ?? []) as MoqRuleRow[]));
    setMoqRuleRows((moqRes.data ?? []) as MoqRuleRow[]);
    completeChannelRequest(() => ownsLatestRequest() && isCurrent());
  };

  const reloadProductAuthority = async (productId: string) => {
    await Promise.all([loadProductMedia(productId), loadChannelAuthority(productId)]);
  };

  // Tracks which product id's initial row fetch is the current, non-superseded one — a
  // slower fetch for a product the user has since navigated away from must not populate
  // the newer product's form, clear it, surface a stale error, or end the newer request's
  // loading state (Defect 2).
  const productFetchRequestIdRef = useRef<string | null>(null);
  // The product exactly as stored when this editor read it. A save is checked against this.
  const storedRowRef = useRef<{ id: string; row: Record<string, unknown> } | null>(null);

  // A navigation to the SAME product must rehydrate media and channel authority:
  // id===loadedId prevents a redundant product-row fetch but must not skip hydration.
  // reloadProductAuthority is an unstable render closure; rerun only for a changed
  // product identity, loaded row or browser-navigation session.
  // biome-ignore lint/correctness/useExhaustiveDependencies: see comment above.
  useEffect(() => {
    if (!id || isNew) {
      setProductFetchPending(false);
      return;
    }
    if (!shouldFetchById(isNew, id, loadedId)) {
      setProductFetchPending(false);
      void reloadProductAuthority(id);
      return;
    }

    let cancelled = false;
    productFetchRequestIdRef.current = id;
    setProductFetchPending(true);
    setFailedLoadId(null);

    supabase
      .from("products")
      .select("*")
      .eq("id", id)
      .single()
      .then(({ data, error }) => {
        if (!isCurrentAsyncRequest(id, cancelled, productFetchRequestIdRef.current)) return;

        if (error || !data) {
          setProductFetchPending(false);
          setFailedLoadId(id);
          return;
        }

        if (data) {
          const loaded = dbProductToForm(data);
          storedRowRef.current = { id, row: data };
          palletBaselineRef.current = { id, form: loaded };
          complianceBaselineRef.current = pickComplianceBaseline(loaded);
          setComplianceMetaMap(buildComplianceMetaFromSavedProduct(loaded));
          setLoadedId(id);
          setForm(loaded);
          // loadedId triggers the authority-hydration effect above; an older
          // product fetch must not mark hydrated before the latest requests finish.
        }
        setProductFetchPending(false);
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, isNew, loadedId, location.key, loadAttempt]);

  const loadFailed = !isNew && failedLoadId === id && loadedId !== id;

  const set = (k: string, v: unknown) => {
    setDirty(true);
    setSubmitError(null);
    setForm((f: Record<string, unknown>) => ({ ...f, [k]: v }));
  };

  const patch = (p: Record<string, unknown>) => {
    setDirty(true);
    setSubmitError(null);
    setForm((f: Record<string, unknown>) => ({ ...f, ...p }));
  };

  // ── Master Spec V1.2: governed taxonomy, pending-review labels, reciprocal units ──────────
  const taxonomy = useTaxonomy();
  const editorKey = isNew ? "new" : (savedProductId ?? "new");
  const { begin: beginTaxonomyRequest, updateCategory: updateTaxonomyCategory } =
    useTaxonomyRequestOwner(authoritySessionKey, String(form.category_code ?? ""));

  /** Merge a pending-review label into the LATEST form state (not a render-time snapshot). */
  const addPending = (field: string, label: string) => {
    setDirty(true);
    setForm((f: Record<string, unknown>) => ({
      ...f,
      classification_review: addPendingClassification(f.classification_review, field, label),
    }));
  };

  const latestTaxonomyRules = useRef(taxonomy.rules);
  useLayoutEffect(() => {
    latestTaxonomyRules.current = taxonomy.rules;
  }, [taxonomy.rules]);

  const categoryOptions = useMemo(() => taxonomy.optionsFor("category"), [taxonomy]);
  const packagingOptions = useMemo(() => taxonomy.optionsFor("packaging"), [taxonomy]);
  const subcategoryOptions = useMemo(
    () => taxonomy.subcategoriesFor(form.category_code, form.division_code),
    [taxonomy, form.category_code, form.division_code],
  );

  // Codes returned by a successful insert. The picker callbacks run from a render that predates
  // the insert, so they cannot find the new code in their own option lists.
  const createdCodesRef = useRef(new Map<string, string>());

  /** Insert into sku_code_rules when RLS allows; otherwise keep the label as pending review. */
  const createTaxonomyOption = async (
    codeType: "category" | "subcategory" | "packaging",
    label: string,
  ) => {
    if (codeType === "subcategory" && !form.category_code) {
      throw new Error("Pick a Category first so this subcategory is filed under it.");
    }
    const parentCategory = String(form.category_code ?? "");
    const request = beginTaxonomyRequest(codeType, parentCategory);
    if (!request) return null;
    try {
      const created = await taxonomy.createRule(codeType, label, parentCategory);
      // The persisted shared rule remains in the taxonomy even if this form moved on.
      if (!request.isCurrent()) return null;
      const key =
        codeType === "subcategory"
          ? `subcategory:${parentCategory}:${created.v}`
          : `${codeType}:${created.v}`;
      createdCodesRef.current.set(key, created.label);
      return created;
    } catch {
      if (!request.isCurrent()) return null;
      addPending(codeType, label);
      toast.info(
        `“${label}” saved as pending review — an admin will approve it before it becomes official.`,
      );
      // Pending review is not a selection: keep the product's current approved value.
      return null;
    }
  };

  const pickCategory = (code: string, label?: string) => {
    const known =
      categoryOptions.find((o) => o.v === code) ??
      (createdCodesRef.current.has(`category:${code}`)
        ? { v: code, label: createdCodesRef.current.get(`category:${code}`) ?? code }
        : undefined);
    const nextLabel = known?.label ?? label ?? code;
    updateTaxonomyCategory(known ? code : "");
    const rules = latestTaxonomyRules.current;
    setDirty(true);
    setSubmitError(null);
    setForm((current: Record<string, unknown>) =>
      applyCategorySelection(current, known ? code : "", nextLabel, rules),
    );
  };

  const pickSubcategory = (code: string, label?: string) => {
    const createdLabel = createdCodesRef.current.get(`subcategory:${form.category_code}:${code}`);
    const known =
      subcategoryOptions.find((o) => o.v === code) ??
      (createdLabel ? { v: code, label: createdLabel } : undefined);
    patch({ subcategory_code: known ? code : "", subcategory: known?.label ?? label ?? code });
  };

  const pickPackaging = (code: string) => {
    const known =
      packagingOptions.some((o) => o.v === code) ||
      createdCodesRef.current.has(`packaging:${code}`);
    patch({ packaging_code: known ? code : "" });
  };

  const onPickFamily = (key: string) => {
    patch(applyFamilyChoice(key));
  };

  const [exportEnabled, setExportEnabled] = useState(false);
  // The disclosure belongs to one product: start closed for each, then open for export data.
  // biome-ignore lint/correctness/useExhaustiveDependencies: editorKey is the trigger
  useEffect(() => {
    setExportEnabled(false);
  }, [editorKey]);
  // Reveal export logistics for products that already carry export data.
  useEffect(() => {
    if (
      form.export_price ||
      form.cartons_per_pallet ||
      form.master_cartons_per_pallet ||
      form.pallet_uom
    )
      setExportEnabled(true);
  }, [form.export_price, form.cartons_per_pallet, form.master_cartons_per_pallet, form.pallet_uom]);

  /** Editing one of pieces/kg and piece weight updates only the other. */
  const onReciprocalEdit = (field: "pieces_per_kg" | "approximate_piece_weight_g", value: string) =>
    patch({ [field]: value, ...reciprocalPatch(field, value) });

  // Numbering is derived from the sections actually rendered, so hiding one never skips a number.
  const primarySections = [
    { value: "identity", title: "Basics & Classification" },
    { value: "uom", title: "Pack, UOM & Pricing" },
    ...(isNew
      ? []
      : [{ value: "media", title: isTestingMediaGovernance() ? "Hero image" : "Media" }]),
    { value: "dimensions", title: "Shipping & Carton" },
  ];

  const readinessLanes = useMemo(() => computeReadinessLanes({ ...form }), [form]);

  // Open the specialist drawer (never close it) when the selected family or a toggle makes
  // specialist sections relevant.
  useEffect(() => {
    if (
      form.product_class === "semi_prepared_frozen" ||
      form.private_label_allowed ||
      form.customization_allowed ||
      form.bom_required
    ) {
      setShowAdvancedTabs(true);
    }
  }, [
    form.product_class,
    form.private_label_allowed,
    form.customization_allowed,
    form.bom_required,
  ]);

  const changeTab = (value: string) => {
    const leaving = tab as ProductEditTab;
    const gate = validateProductEditStep(leaving, form);
    if (!gate.ok && primarySections.some((s) => s.value === leaving)) {
      toast.error(gate.issues[0]?.message ?? "Complete this step before continuing.");
      return;
    }
    startTransition(() => setTab(value));
  };

  const normaliseUomLabel = (label: string) => label.trim().toLowerCase();

  /** Choosing a unit also fills that channel's price basis when it is blank or still automatic. */
  const onUomChange = (field: string, basisField: string, value: string) => {
    const next: Record<string, unknown> = { [field]: value };
    const basis = String(form[basisField] ?? "").trim();
    const previousUom = String(form[field] ?? "").trim();
    // Only a blank basis, or one this editor generated for the previous UOM, is replaced.
    const isAutomatic = !basis || (previousUom !== "" && basis === `per ${previousUom}`);
    if (value && isAutomatic) next[basisField] = `per ${value}`;
    patch(next);
  };

  const recipConflict = reciprocalConflict(form.pieces_per_kg, form.approximate_piece_weight_g);
  const autoConversionNote = buildConversionNote(form);

  /**
   * Point 32 follow-up (#229): the variant relationship editor writes directly to
   * `products`/`product_variants` and is already persisted by the time it calls this — unlike
   * `patch`, it must not mark the form dirty or suggest there's a pending save.
   */
  const applyVariantRelationshipPatch = (p: Record<string, unknown>) => {
    setForm((f: Record<string, unknown>) => ({ ...f, ...p }));
  };

  // Hydrate the destination draft key before autosave may write to that key.
  // A single mounted ProductEdit can navigate A -> New -> B: a global boolean
  // "restored" flag would skip New's draft and overwrite it with A's form.
  useProductEditorLocalDraft(draftKey, form, setForm);

  useEffect(() => {
    const onUnload = (e: BeforeUnloadEvent) => {
      if (dirty) {
        e.preventDefault();
        e.returnValue = "";
      }
    };

    window.addEventListener("beforeunload", onUnload);
    return () => window.removeEventListener("beforeunload", onUnload);
  }, [dirty]);

  useEffect(() => {
    if (form.main_department !== "packing_assembly") return;

    setForm((f: Record<string, unknown>) => {
      if (f.bom_required === true && !f.production_department) return f;

      return {
        ...f,
        bom_required: true,
        production_department: "",
      };
    });
  }, [form.main_department]);

  useEffect(() => {
    if (form.main_department !== "third_party_goods_store") return;

    setForm((f: Record<string, unknown>) => {
      if (!f.production_department) return f;
      return { ...f, production_department: "" };
    });
  }, [form.main_department]);

  useEffect(() => {
    if (form.product_class === "gift_hamper") {
      setForm((f: Record<string, unknown>) => {
        const next = {
          ...f,
          main_department: "packing_assembly",
          bom_required: true,
          production_department: "",
        };

        if (
          f.main_department === next.main_department &&
          f.bom_required === next.bom_required &&
          f.production_department === next.production_department
        ) {
          return f;
        }

        return next;
      });
    }

    if (form.product_class === "packaging_decoration_material") {
      setForm((f: Record<string, unknown>) => {
        const next = {
          ...f,
          main_department: f.main_department || "third_party_goods_store",
          production_department: "",
          fixed_carton_required: true,
        };

        if (
          f.main_department === next.main_department &&
          f.production_department === next.production_department &&
          f.fixed_carton_required === next.fixed_carton_required
        ) {
          return f;
        }

        return next;
      });
    }
  }, [form.product_class]);

  // Deliberately only reacts to `customization_allowed` turning on — `set` is recreated every
  // render, and `form.customization_caution` must stay excluded so this doesn't re-fire and
  // clobber a caution message the operator has since edited.
  // biome-ignore lint/correctness/useExhaustiveDependencies: see comment above.
  useEffect(() => {
    if (form.customization_allowed && !form.customization_caution) {
      set("customization_caution", DEFAULT_CAUTION);
    }

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.customization_allowed]);

  const cls = form.product_class;
  const isPackingAssembly = form.main_department === "packing_assembly";
  const profile: Partial<ProductTypeProfile> = PRODUCT_TYPE_PROFILES[form.product_type || ""] || {};
  const showPrivateLabel = !!profile.showPrivateLabel || cls === "ready_pack";
  const showCustomization =
    !!profile.showCustomization || cls === "gift_hamper" || cls === "service_or_customization";
  const cartonConfigActive =
    !!form.fixed_carton_required || !!form.carton_qty || !!form.master_carton_qty;
  const cartonCbmPreview = cartonCbm({
    l: String(form.carton_l_cm ?? ""),
    w: String(form.carton_w_cm ?? ""),
    h: String(form.carton_h_cm ?? ""),
  });
  const derivedCbmPreview = useMemo(
    () => deriveCbmFromCm(form.dimension_l_cm, form.dimension_w_cm, form.dimension_h_cm),
    [form.dimension_l_cm, form.dimension_w_cm, form.dimension_h_cm],
  );
  const showFrozen = cls === "semi_prepared_frozen";
  const canManageBom =
    roles.includes("owner") || roles.includes("admin") || roles.includes("product_manager");

  const bomRelevant =
    isPackingAssembly ||
    cls === "ready_pack" ||
    cls === "gift_hamper" ||
    cls === "packaging_decoration_material" ||
    !!form.bom_required;

  const showBom = bomRelevant || canManageBom;

  const expectedBomType =
    cls === "gift_hamper"
      ? "hamper_bom"
      : cls === "ready_pack" || isPackingAssembly
        ? "internal_bom"
        : null;

  const missing = useMemo(() => {
    const m: string[] = [];

    if (!form.product_name) m.push("Product name");
    if (!form.product_class) m.push("Product class");
    if (!form.product_type && !form.category) {
      m.push("Product type or category");
    }

    if (isContributorMode) return m;

    if (!form.sku) m.push("SKU");
    if (!form.main_department) m.push("Main department");
    if (form.main_department === "ready_goods_store" && !form.production_department) {
      m.push("Production department");
    }
    if (
      form.private_label_allowed &&
      (!form.private_label_moq || !form.private_label_cost_per_unit)
    ) {
      m.push("Private label MOQ & cost");
    }

    return m;
  }, [form, isContributorMode]);

  // Single availability rule shared by blocker links and the readiness-bar jump, so a
  // hidden/inactive tab (e.g. private label when not applicable) is never selected.
  const blockerJumpTarget = (message: string) => {
    const target = editorBlockerTarget(message);
    if (
      !target ||
      (isNew && ["media", "product_truth"].includes(target.tab)) ||
      (target.tab === "private_label" && !showPrivateLabel) ||
      (target.tab === "channels" && isNew)
    )
      return null;
    return target;
  };

  const jumpToBlocker = (message: string) => {
    const target = blockerJumpTarget(message);
    if (!target) return;
    if (isAdvancedProductEditTab(target.tab)) setShowAdvancedTabs(true);
    setTab(target.tab);
    setFocusRequest(target);
  };

  const blockerAction = (message: string) => {
    if (!blockerJumpTarget(message)) return message;

    return (
      <button
        type="button"
        className="text-left underline underline-offset-2"
        onClick={() => jumpToBlocker(message)}
      >
        {message}
      </button>
    );
  };

  const ensureCatalogueReadyForPersistence = () => {
    if (!form.is_catalogue_ready) return true;
    const latestGate = gateCatalogueReadyByAuthority(
      catalogueReadySaveGateRef.current,
      isAuthorityHydratedNow(),
    );
    if (latestGate.allowed === true) return true;
    const message = catalogueReadyBlockedMessage(latestGate);
    setSubmitError(message);
    toast.error(`Cannot save as catalogue-ready — ${message}`);
    return false;
  };

  const save = async (isCurrent: () => boolean) => {
    setSubmitError(null);

    // Pallet quantities are optional, but never silently coerced or inferred.
    // The same guard applies to direct product writes and governed draft submissions.
    const palletValidation = validatePalletMetadata(form);
    if (!palletValidation.valid) {
      const message = palletValidation.errors.join("; ");
      setSubmitError(message);
      toast.error(message);
      return;
    }

    // Contradictory pieces/kg vs grams/piece must never be saved.
    const reciprocalIssue = reciprocalConflict(form.pieces_per_kg, form.approximate_piece_weight_g);
    if (reciprocalIssue) {
      setSubmitError(reciprocalIssue);
      toast.error(reciprocalIssue);
      return;
    }

    if (missing.length > 0) {
      const message =
        missing.length === 1 && missing[0] === "Product name"
          ? "Product name is required."
          : isContributorMode
            ? `Draft not submitted: missing ${missing.join(", ")}`
            : `Fix missing fields: ${missing.join(", ")}`;

      setSubmitError(message);
      toast.error(message);
      return;
    }

    // Validate before async permission probes, then *again* immediately before
    // each persistence path; a newer authority request can start during awaits.
    if (!ensureCatalogueReadyForPersistence()) return;

    const canDirectWrite = await canWriteProductsDirectly(roles);
    if (!isCurrent()) return;
    const isContributor = isContributorMode || (await isCatalogueContributor());
    if (!isCurrent()) return;
    const savePath = resolveFullEditorSavePath({
      identity: editorIdentity,
      canDirectWrite,
      isContributor,
      fetchPending: productFetchPending,
      loadedId,
    });

    if (savePath.allowed !== true) {
      setSubmitError(savePath.reason);
      toast.error(savePath.reason);
      return;
    }

    if (savePath.kind === "contributor_draft") {
      const baseline = palletBaselineRef.current;
      const saved = baseline && baseline.id === id ? baseline.form : {};
      const reason = palletMetadataDraftBlockReason(form, saved);
      if (reason) {
        setSubmitError(reason);
        toast.error(reason);
        return;
      }
    }

    const moqPackingValidation = validateMoqAgainstPrimaryPacking(form);
    if (moqPackingValidation.ok === false) {
      setLoading(false);
      setSubmitError(moqPackingValidation.message);
      toast.error(moqPackingValidation.message);
      return;
    }

    const factualValidation = factualCompositionSaveValidation(form);
    if (factualValidation.ok !== true) {
      setLoading(false);
      setSubmitError(factualValidation.message);
      toast.error(factualValidation.message);
      return;
    }

    const payload: Record<string, unknown> = {
      ...form,
      bom_required: isPackingAssembly || !!form.bom_required,
      production_department:
        form.main_department === "ready_goods_store" ? form.production_department : null,
    };

    payload.unit_conversion_note = composeConversionNote(
      buildConversionNote(form),
      String(form.unit_conversion_special ?? ""),
    );

    NUMERIC_FIELDS.forEach((k) => {
      payload[k] = payload[k] === "" || payload[k] == null ? null : Number(payload[k]);
    });

    Object.keys(payload).forEach((k) => {
      if (payload[k] === "") payload[k] = null;
    });

    [
      "is_active",
      "is_catalogue_ready",
      "sku_locked",
      "fixed_carton_required",
      "private_label_allowed",
      "customization_allowed",
      "bom_required",
    ].forEach((k) => {
      payload[k] = k === "bom_required" ? isPackingAssembly || !!form[k] : !!form[k];
    });

    const builderInputs = builderDraftInputs.current;
    const matchesEditor =
      builderInputs?.editorId === id && builderInputs?.family === resolveDisplayFamilyKey(form);
    const inputs = matchesEditor ? builderInputs?.inputs : undefined;
    const mappedCount =
      typeof payload.packaging_code === "string"
        ? cartonCountForPack("loose_countable", payload.packaging_code)
        : null;
    const serializeDraft = () =>
      serializeBuilderDraft({
        cartonCount:
          inputs?.cartonCount ||
          String(form.packs_per_master_carton ?? "").trim() ||
          mappedCount?.toString() ||
          "",
        storageModes: inputs?.storageModes,
      });
    if (savePath.kind === "direct_write") {
      const safePayload = stripUnapprovedComplianceFields(
        payload,
        roles,
        complianceBaselineRef.current,
        complianceMetaMap,
      );

      const storedRow = storedRowRef.current?.id === id ? storedRowRef.current?.row : undefined;
      if (!isNew && !storedRow) {
        setSubmitError("The product has not finished loading. Reload the page and try again.");
        return;
      }
      const loadedForm = isNew || !storedRow ? null : dbProductToForm(storedRow);

      const blocked =
        skuSaveBlockReason(safePayload.sku, storedRow?.sku) ??
        priceEntryError(safePayload, loadedForm);
      if (blocked) {
        setLoading(false);
        setSubmitError(blocked);
        toast.error(blocked);
        return;
      }

      const variantGuard = assertVariantHierarchySaveAllowed(safePayload);
      if (variantGuard.ok === false) {
        setLoading(false);
        setSubmitError(variantGuard.reason);
        toast.error(variantGuard.reason);
        return;
      }

      let productRow: Record<string, unknown>;
      try {
        productRow = productEditDirectProductsRow(safePayload);
        if (isNew && inputs) {
          const builderDraft = serializeDraft();
          Object.assign(productRow, builderDraft.packing, builderDraft.productBuilder);
        }
      } catch (error) {
        const message =
          error instanceof Error ? error.message : "Invalid factual composition for products save.";
        setLoading(false);
        setSubmitError(message);
        toast.error(message);
        return;
      }

      const validation = validateProductSavePayload(productRow, isNew ? "create" : "update");
      if (validation.ok !== true) {
        const message = productSaveValidationMessage(validation);
        setLoading(false);
        setSubmitError(message);
        toast.error(message);
        return;
      }

      if (isNew) {
        try {
          await assertNoBlockingProductCollisions({
            sku: productRow.sku as string,
          });
        } catch (error) {
          const message =
            error instanceof Error ? error.message : "Product identity collision detected.";
          if (!isCurrent()) return;
          setLoading(false);
          setSubmitError(message);
          toast.error(message);
          return;
        }
        if (!isCurrent()) return;
      }

      // productRow is a dynamically-assembled Record<string, unknown> (built from the free-form
      // form state via productEditDirectProductsRow/formToDbProductPayload), not the generated Insert/Update
      // row shape, so the generated client's excess-property check rejects it structurally even
      // though validateProductSavePayload() above already vetted its actual columns.
      if (!isCurrent() || !ensureCatalogueReadyForPersistence()) return;
      const res =
        isNew || !storedRow
          ? // eslint-disable-next-line @typescript-eslint/no-explicit-any
            await (supabase as any).from("products").insert(productRow).select().single()
          : await updateProductSafely(id as string, productRow, storedRow);

      if (res.error) {
        if (!isCurrent()) return;
        const message =
          typeof res.error === "string" ? res.error : formatProductSaveError(res.error);
        setSubmitError(message);
        toast.error(message);
        return;
      }

      const savedId = res.data.id as string;
      storedRowRef.current = { id: savedId, row: res.data };
      const priceForm = changedPriceForm(safePayload, loadedForm);
      const pricingSync = await syncChannelPricingFromForm(priceForm, savedId);
      if (!isCurrent()) return;
      if (pricingSync.ok !== true && pricingSync.message) {
        setUnsentPrices({
          id: savedId,
          message: pricingSync.message,
          // A new product reloads under its own address, which clears the typed price.
          kept: !isNew,
        });
        toast.warning(`Product saved; channel pricing sync failed: ${pricingSync.message}`);
      } else if (pricingSync.count > 0) {
        toast.message(
          `${pricingSync.count} channel price${pricingSync.count === 1 ? "" : "s"} submitted for approval.`,
        );
        await loadChannelAuthority(savedId, isCurrent);
        if (!isCurrent()) return;
      }

      const reloaded = dbProductToForm(res.data);
      complianceBaselineRef.current = pickComplianceBaseline(reloaded);
      setComplianceMetaMap(buildComplianceMetaFromSavedProduct(reloaded));

      try {
        localStorage.removeItem(draftKey);
      } catch {
        // Ignore removal failures — a stale draft key left behind is harmless (it's overwritten
        // on the next edit).
      }

      const pricesSent = pricingSync.ok === true || !pricingSync.message;
      if (pricesSent) setUnsentPrices(null);
      // Unsent prices stay in the form, marked unsaved, so the next Save sends them.
      setDirty(!pricesSent);
      setForm(pricesSent ? reloaded : formWithUnsentPrices(reloaded, priceForm));
      toast.success(pricesSent ? "Saved" : "Product saved. Prices were not sent.");
      if (isNew) {
        nav(`/products/${res.data.id}`);
      }
      return;
    }

    if (savePath.kind === "contributor_draft") {
      const contentQuantity = fullEditorContentQuantity(form);
      if (!contentQuantity.ok) {
        setSubmitError(contentQuantity.message);
        toast.error(contentQuantity.message);
        return;
      }
      const packPreview = getPrimaryPackPreview(payload);

      const optionalReviewFlags = {
        sku: true,
        pricing: true,
        compliance: true,
        nutrition: true,
        bom_mapping: true,
        main_department: !payload.main_department,
        production_department:
          payload.main_department === "ready_goods_store" && !payload.production_department,
        moq: !payload.moq_value,
        private_label_terms:
          !!payload.private_label_allowed &&
          (!payload.private_label_moq || !payload.private_label_cost_per_unit),
      };

      const builderDraft = serializeDraft();
      const groupedPayload = {
        ...(builderDraft.productBuilder.storage_modes
          ? { product_builder: builderDraft.productBuilder }
          : {}),
        identity: {
          product_name: payload.product_name,
          original_name: payload.short_name,
          product_class: payload.product_class,
          product_type: payload.product_type,
          category: payload.category,
          subcategory: payload.subcategory,
          description: payload.description,
          short_description: payload.short_description,
          main_department: payload.main_department,
          production_department: payload.production_department,
        },
        aliases: {
          suggested_aliases: [payload.product_name, payload.short_name].filter(Boolean),
        },
        classification_review: form.classification_review ?? { pending: [] },
        sku_draft: {
          sku: payload.sku,
          division_code: payload.division_code,
          category_code: payload.category_code,
          subcategory_code: payload.subcategory_code,
          packaging_code: payload.packaging_code,
          note: "SKU will be generated/finalized by admin during approval.",
        },
        uom: {
          primary_uom: payload.primary_uom,
          b2b_uom: payload.b2b_uom,
          retail_uom: payload.retail_uom,
          approx_piece_weight_g: payload.approximate_piece_weight_g,
          pieces_per_kg: payload.approximate_piece_weight_g
            ? Number((1000 / Number(payload.approximate_piece_weight_g)).toFixed(2))
            : payload.pieces_per_kg,
          unit_conversion_note: payload.unit_conversion_note || "Manual conversion required",
        },
        packing: {
          primary_pack_type: payload.primary_pack_type || payload.packaging_code || "NA",
          pack_uom: payload.primary_pack_uom || payload.carton_uom,
          ...fullEditorDraftContentPacking(contentQuantity.quantity),
          ...builderDraft.packing,
          pack_preview: packPreview,
          pack_size: payload.pack_size,
          net_weight_g: payload.net_weight_g,
          gross_weight_g: payload.gross_weight_g,
          legacy_moq_note:
            payload.carton_logic || "Advanced carton logic will be finalized in Central App.",
        },
        moq: {
          b2b_moq: payload.moq_value,
          retail_moq: null,
          moq_rule_type: payload.moq_rule_type,
          moq_value: payload.moq_value,
          moq_uom: payload.moq_uom,
          increment_value: payload.increment_value,
          increment_uom: payload.increment_uom,
        },
        pricing: {
          hsn: payload.hsn_code,
          gst_rate: payload.gst_rate,
          currency: payload.currency,
          mrp: payload.mrp,
          // Trade prices are business decisions, never derived from MRP.
          bulk_price: null,
          wholesale_price: null,
          b2b_price: payload.b2b_price,
          export_price: payload.export_price ? Math.round(Number(payload.export_price)) : null,
        },
        compliance: withCompanyLabelDefaults(
          appendLiveLegalFieldsToContributorCompliance(
            {
              ...factualCompositionDraftPayload(payload),
              manufactured_by: COMPANY_IDENTITY.legalName,
              production_unit: COMPANY_IDENTITY.address,
              customer_care: `Call ${COMPANY_IDENTITY.carePhone} | E-Mail: ${COMPANY_IDENTITY.email}`,
              complaint_text:
                "If dissatisfied, tell us why and send the packet(s) along with bill of purchase to the above-mentioned address.",
              label_disclaimer: "Draft label data — requires admin/compliance approval.",
            },
            payload,
          ),
        ),
        private_label: {
          available: payload.private_label_allowed,
          moq: payload.private_label_moq,
          moq_uom: payload.private_label_moq_uom,
          cost_per_pc: payload.private_label_cost_per_unit,
          setup_cost: payload.private_label_upfront_cost,
        },
        customization: {
          available: payload.customization_allowed,
          types: payload.customization_types || [],
          note: payload.customization_note,
          caution: payload.customization_caution,
        },
        bom: {
          required: payload.bom_required,
          expected_type:
            payload.product_class === "gift_hamper"
              ? "hamper_bom"
              : payload.product_class === "ready_pack" ||
                  payload.main_department === "packing_assembly"
                ? "internal_bom"
                : null,
          internal_bom: payload.internal_bom || [],
          hamper_bom: payload.hamper_bom || [],
        },
        ops: {
          operational_notes: composeOperationalNotesEmbeds({
            notes: form.operational_notes,
            classification_review: form.classification_review,
            pa_visual_sop: form.pa_visual_sop,
            sop_identity: {
              sku: payload.sku,
              product_id: isNew ? null : (id as string),
            },
          }),
          pricing_notes: payload.pricing_notes,
          material_type: payload.material_type,
          dimensions: buildDimensionsText(payload),
        },
        selling_profile: form.product_type || form.product_class,
        auto_generated_flags: {
          aliases: true,
          descriptions: true,
          pricing_suggestions: true,
          compliance_suggestions: true,
        },
        needs_admin_review_flags: optionalReviewFlags,
      };

      if (!isCurrent() || !ensureCatalogueReadyForPersistence()) return;
      const draftRes = await submitCatalogueDraft({
        draftType: "product",
        operation: isNew ? "create" : "update",
        payload: groupedPayload,
        targetRecordId: isNew ? null : (id as string),
      });

      if (!isCurrent()) return;

      if (draftRes.ok !== true) {
        const message = `Draft submit failed: ${draftRes.message}`;
        setSubmitError(message);
        toast.error(message);
        return;
      }

      try {
        localStorage.removeItem(draftKey);
      } catch {
        // Ignore removal failures — a stale draft key left behind is harmless (it's overwritten
        // on the next edit).
      }

      setDirty(false);
      toast.success(draftRes.message);
      nav(
        draftRes.draftId
          ? `${location.pathname}?builderDraft=${encodeURIComponent(draftRes.draftId)}`
          : "/products",
      );
      return;
    }
  };

  const handleSave = () => {
    const request = beginSaveRequest();
    if (!request) return;
    setLoading(true);
    void save(request.isCurrent)
      .catch((error: unknown) => {
        if (!request.isCurrent()) return;
        const message =
          error instanceof Error ? error.message : "Product save failed. Please retry.";
        setSubmitError(message);
        toast.error(message);
      })
      .finally(() => {
        if (!request.isCurrent()) return;
        request.release();
        setLoading(false);
      });
  };

  const saveShortcutRef = useRef(handleSave);
  const saveShortcutDisabledRef = useRef(false);
  useLayoutEffect(() => {
    saveShortcutRef.current = handleSave;
    saveShortcutDisabledRef.current =
      loading || productFetchPending || loadFailed || Boolean(savedBuilderDraftId);
  });
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!isProductSaveShortcut(event) || saveShortcutDisabledRef.current) return;
      event.preventDefault();
      saveShortcutRef.current();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  if (savedBuilderDraftId) {
    const receipt = savedBuilderDraft?.id === savedBuilderDraftId ? savedBuilderDraft : null;
    return (
      <div className="space-y-4">
        <PageHeader
          title="Submitted product draft"
          subtitle={`Draft ${savedBuilderDraftId}`}
          actions={<DraftReceiptActions />}
        />
        {receipt?.inputs ? (
          <dl>
            <dt>Packs per master carton</dt>
            <dd>{receipt.inputs.cartonCount || "—"}</dd>
            <dt>Storage modes</dt>
            <dd>{receipt.inputs.storageModes?.join(", ") || "—"}</dd>
          </dl>
        ) : (
          <p role="status">
            {receipt?.unavailable ? "Product draft is unavailable." : "Loading draft…"}
          </p>
        )}
      </div>
    );
  }

  if (editorIdentity.kind === "invalid") {
    return (
      <PageHeader
        title="Product unavailable"
        subtitle={editorIdentity.reason}
        actions={
          <Button variant="outline" onClick={() => nav("/products")}>
            Back to products
          </Button>
        }
      />
    );
  }

  if (!isNew && loadedId !== id && !loadFailed) {
    return (
      <div role="status" className="py-12 text-center text-sm text-muted-foreground">
        Loading product…
      </div>
    );
  }

  if (loadFailed) {
    return (
      <div role="alert">
        <PageHeader
          title="Product could not be loaded"
          subtitle="Nothing was opened, so there is nothing to edit or save. Check your connection and try again. If it still fails, the product may have been removed."
          actions={
            <>
              <Button variant="outline" onClick={() => nav("/products")}>
                Back to products
              </Button>
              <Button onClick={() => setLoadAttempt((n) => n + 1)}>Retry</Button>
            </>
          }
        />
      </div>
    );
  }

  const leave = () => {
    if (dirty && !window.confirm("You have unsaved changes. Leave this form?")) return;
    nav("/products");
  };
  const saveLabel = loading ? "Saving…" : isContributorMode ? "Submit Draft" : "Save";
  const stepIndex = primarySections.findIndex((section) => section.value === tab);
  const nextStep = stepIndex < 0 ? undefined : primarySections[stepIndex + 1];
  // Same list, in the same order, as the tab strip.
  const stepOptions = [
    ...primarySections.map((section, index) => ({
      value: section.value,
      label: `Step ${index + 1} of ${primarySections.length}: ${section.title}`,
    })),
    ...(isNew ? [] : [{ value: "product_truth", label: "Product Truth" }]),
    ...(showAdvancedTabs
      ? [
          showPrivateLabel && { value: "private_label", label: "Private Label" },
          showCustomization && { value: "customisation", label: "Customisation" },
          showFrozen && { value: "frozen", label: "Frozen" },
          showBom && { value: "bom", label: "BOM" },
          !isNew && { value: "channels", label: "Business Rules" },
          { value: "compliance", label: "Compliance" },
          { value: "ops", label: "Ops Notes" },
        ].filter((option): option is { value: string; label: string } => Boolean(option))
      : []),
  ];

  return (
    <>
      <CatalogueWriteModeBanner />

      <PageHeader
        title={isNew ? "New Product" : form.product_name || "Edit Product"}
        subtitle="Master record · catalogue, label, and media-ready."
        actions={
          <>
            {!isNew && id && (
              <ProductActionsMenu
                product={{
                  id,
                  sku: form.sku,
                  product_name: form.product_name,
                  name: form.name,
                  archived_at: form.archived_at,
                }}
                onChanged={() => nav("/products")}
                hasUnsavedChanges={dirty}
              />
            )}
            {/* On a phone these two live in the bottom bar, which stays on screen. */}
            <Button variant="outline" className="hidden sm:inline-flex" onClick={leave}>
              Back
            </Button>
            <Button
              className="hidden sm:inline-flex"
              onClick={handleSave}
              disabled={loading || productFetchPending}
            >
              {saveLabel}
            </Button>
          </>
        }
      />

      {unsentPrices && unsentPrices.id === id && (
        <div
          role="alert"
          className="mb-4 rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm"
        >
          The product is saved, but its prices were not sent for approval: {unsentPrices.message}.
          {unsentPrices.kept
            ? " Press Save again to resend them."
            : " Enter them again and press Save."}
        </div>
      )}

      {submitError && (
        <div className="mb-4 flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
          <AlertTriangle className="h-4 w-4 mt-0.5" />
          <div>{submitError}</div>
        </div>
      )}

      <ProductReadinessStrip
        lanes={readinessLanes}
        onAction={(a) => {
          const target = a.tab ?? "identity";
          if (isAdvancedProductEditTab(target)) setShowAdvancedTabs(true);
          setTab(target);
          setFocusRequest({ tab: target, field: a.target });
        }}
      />

      <ReadinessBar
        blockers={missing}
        renderBlocker={blockerAction}
        onJumpFirst={jumpToBlocker}
        firstActionable={missing.find((item) => blockerJumpTarget(item) !== null)}
        readyLabel={isContributorMode ? "Draft essentials complete" : "Core essentials complete"}
      />

      {(dirty || isContributorMode) && (
        <div className="mb-4">
          <AuthorityStatusBadges
            show={{
              authority_draft: dirty || isContributorMode,
              central_live_write_disabled: false,
            }}
          />
        </div>
      )}

      <div className="grid lg:grid-cols-3 gap-6 min-w-0">
        <div className="lg:col-span-2 space-y-6 min-w-0">
          <Tabs value={tab} onValueChange={changeTab}>
            <select
              aria-label="Editor step"
              className="sm:hidden mb-4 h-11 w-full rounded-md border border-input bg-background px-3 text-sm"
              value={tab}
              onChange={(event) => changeTab(event.target.value)}
            >
              {stepOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            <div className="hidden sm:block border-b border-border/60 mb-4">
              <div className="overflow-x-auto">
                <TabsList className="flex h-auto w-max min-w-full justify-start gap-1 bg-transparent px-3 sm:px-0 py-0">
                  {primarySections.map((section, index) => (
                    <TabsTrigger
                      key={section.value}
                      value={section.value}
                      className={TAB_TRIGGER_CLASS}
                    >
                      {index + 1}. {section.title}
                    </TabsTrigger>
                  ))}
                  {!isNew && (
                    <TabsTrigger value="product_truth" className={TAB_TRIGGER_CLASS}>
                      Product Truth
                    </TabsTrigger>
                  )}
                  {showAdvancedTabs && (
                    <span
                      aria-hidden="true"
                      className="self-center px-2 text-xs uppercase tracking-wider text-muted-foreground"
                    >
                      Specialist
                    </span>
                  )}
                  {showAdvancedTabs && showPrivateLabel && (
                    <TabsTrigger value="private_label" className={TAB_TRIGGER_CLASS}>
                      Private Label
                    </TabsTrigger>
                  )}
                  {showAdvancedTabs && showCustomization && (
                    <TabsTrigger value="customisation" className={TAB_TRIGGER_CLASS}>
                      Customisation
                    </TabsTrigger>
                  )}
                  {showAdvancedTabs && showFrozen && (
                    <TabsTrigger value="frozen" className={TAB_TRIGGER_CLASS}>
                      Frozen
                    </TabsTrigger>
                  )}
                  {showAdvancedTabs && showBom && (
                    <TabsTrigger value="bom" className={TAB_TRIGGER_CLASS}>
                      BOM
                    </TabsTrigger>
                  )}
                  {showAdvancedTabs && !isNew && (
                    <TabsTrigger value="channels" className={TAB_TRIGGER_CLASS}>
                      Business Rules
                    </TabsTrigger>
                  )}
                  {showAdvancedTabs && (
                    <TabsTrigger value="compliance" className={TAB_TRIGGER_CLASS}>
                      Compliance
                    </TabsTrigger>
                  )}
                  {showAdvancedTabs && (
                    <TabsTrigger value="ops" className={TAB_TRIGGER_CLASS}>
                      Ops Notes
                    </TabsTrigger>
                  )}
                </TabsList>
              </div>
              <div className="flex justify-end px-3 pb-2 sm:px-0">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    if (showAdvancedTabs && isAdvancedProductEditTab(tab)) setTab("identity");
                    setShowAdvancedTabs((visible) => !visible);
                  }}
                >
                  {showAdvancedTabs
                    ? "Hide Advanced / Specialist Settings"
                    : "Advanced / Specialist Settings"}
                </Button>
              </div>
            </div>

            <TabsContent
              value="identity"
              forceMount
              className="product-edit-step-panel space-y-6 data-[state=inactive]:hidden"
            >
              <div className="card-elevated p-6 grid sm:grid-cols-2 gap-4">
                <Field target="product-name" label="Product Name *">
                  <Input
                    aria-label="Product Name *"
                    value={form.product_name}
                    onChange={(e) => set("product_name", e.target.value)}
                    placeholder="Example: Cashew Pyramid Baklawa / Baklawa Acrylic Box 6 pcs"
                  />
                </Field>

                <Field label="Short Name">
                  <Input
                    aria-label="Short Name"
                    value={form.short_name ?? ""}
                    onChange={(e) => set("short_name", e.target.value)}
                    placeholder="Example: Cashew Pyramid"
                  />
                </Field>

                <Field
                  target="product-class"
                  label="Product Family *"
                  help="The seven agreed families decide which fields, packing rules and departments apply. Pick the closest match; a brand-new family is sent for admin review."
                >
                  <GovSelect
                    ariaLabel="Product Family"
                    value={
                      resolveDisplayFamilyKey(form) ||
                      (form.product_class === "service_or_customization"
                        ? "service_or_customization"
                        : "")
                    }
                    options={familyOptions(form.product_class)}
                    onPick={onPickFamily}
                    strict
                    onPending={(label) => addPending("product_family", label)}
                  />
                  {familyByKey(resolveDisplayFamilyKey(form))?.help && (
                    <div className="text-xs text-muted-foreground">
                      {familyByKey(resolveDisplayFamilyKey(form))?.help}
                    </div>
                  )}
                </Field>

                <Field target="product-type" label="Product Type">
                  <GovSelect
                    ariaLabel="Product Type"
                    value={form.product_type}
                    options={taxonomy.productTypeOptions}
                    onPick={(v) => set("product_type", v)}
                    placeholder="Example: Baklawa, Hamper, Jar pack"
                  />
                </Field>

                <Field target="product-category" label="Category">
                  <CreatableSelect
                    ariaLabel="Category"
                    value={form.category_code || form.category || ""}
                    options={categoryOptions}
                    persistKey="category"
                    placeholder="Example: Baklawa, Dates, Dragees"
                    onChange={(v, o) => pickCategory(v, o?.label)}
                    onCreate={(label) => createTaxonomyOption("category", label)}
                  />
                </Field>

                <Field label="Subcategory">
                  <CreatableSelect
                    ariaLabel="Subcategory"
                    value={form.subcategory_code || form.subcategory || ""}
                    options={subcategoryOptions}
                    emptyPrompt={
                      form.category_code
                        ? "No subcategories yet for this category — type to create one."
                        : "Select a Category first, or type to add a custom Subcategory"
                    }
                    placeholder="Select a Category first"
                    onChange={(v, o) => pickSubcategory(v, o?.label)}
                    onCreate={(label) => createTaxonomyOption("subcategory", label)}
                  />
                </Field>

                <Field
                  target="sku-packaging"
                  label="Packaging"
                  help="Packaging type used in the SKU and for packing rules. All active packaging codes are available."
                >
                  <CreatableSelect
                    ariaLabel="Packaging"
                    value={form.packaging_code ?? ""}
                    options={packagingOptions}
                    persistKey="packaging"
                    placeholder="Example: Loose, Jar 500 g, Rigid box"
                    onChange={(v) => pickPackaging(v)}
                    onCreate={(label) => createTaxonomyOption("packaging", label)}
                  />
                </Field>

                <Field
                  target="main-department"
                  label={isContributorMode ? "Main Department" : "Main Department *"}
                  hint={
                    isContributorMode
                      ? "Optional for draft. Admin can finalize during approval."
                      : "Order first routes to RGS, Packing & Assembly, or Third Party Goods Store."
                  }
                >
                  <GovSelect
                    ariaLabel="Main Department"
                    value={form.main_department}
                    options={MAIN_DEPARTMENTS}
                    onPick={(v) => set("main_department", v)}
                    strict
                    onPending={(label) => addPending("main_department", label)}
                  />
                </Field>

                {form.main_department === "ready_goods_store" && (
                  <Field
                    target="production-department"
                    label={isContributorMode ? "Production Department" : "Production Department *"}
                  >
                    <GovSelect
                      ariaLabel="Production Department"
                      value={form.production_department}
                      options={PRODUCTION_DEPARTMENTS}
                      onPick={(v) => set("production_department", v)}
                      strict
                      onPending={(label) => addPending("production_department", label)}
                    />
                  </Field>
                )}

                <div className="sm:col-span-2">
                  <Field label="Short description">
                    <Input
                      aria-label="Short description"
                      value={form.short_description ?? ""}
                      onChange={(e) => set("short_description", e.target.value)}
                      placeholder="Example: Premium pyramid-shaped baklawa filled with roasted cashews."
                    />
                  </Field>
                </div>

                <div className="sm:col-span-2">
                  <Field label="Description">
                    <Textarea
                      aria-label="Description"
                      rows={4}
                      value={form.description ?? ""}
                      onChange={(e) => set("description", e.target.value)}
                    />
                  </Field>
                </div>
              </div>

              <div id="sku" tabIndex={-1}>
                <SkuBuilder
                  key={authoritySessionKey}
                  value={form}
                  rules={taxonomy.rules}
                  rulesLoaded={taxonomy.rulesLoaded}
                  canOverride={canOverride}
                  productClass={form.product_class}
                  productId={isNew ? null : (savedProductId ?? null)}
                  onChange={patch}
                />
              </div>

              <ProductVariantHierarchyPanel form={form} />

              <ProductVariantRelationshipEditor
                productId={isNew ? null : (id ?? null)}
                productSku={typeof form.sku === "string" ? form.sku : null}
                onRelationshipChange={applyVariantRelationshipPatch}
              />

              {isContributorMode && (
                <div className="rounded-md border border-accent/30 bg-accent-soft/30 p-3 text-xs text-muted-foreground">
                  SKU will be generated/finalized by admin during approval.
                </div>
              )}

              {!isNew && (
                <AliasManager
                  id="product-language-terms"
                  productId={savedProductId}
                  productName={form.product_name ?? ""}
                  onAliasesChange={() => setLanguageTermsRefreshKey((n) => n + 1)}
                />
              )}

              <ProductBuilderPanel
                productId={isNew ? null : (id ?? null)}
                familyKey={
                  resolveDisplayFamilyKey(form) === "service_or_customization"
                    ? ""
                    : (resolveDisplayFamilyKey(form) as ProductFamilyKey | "")
                }
                canWriteMaster={!isContributorMode && !isNew}
                formPackMoqBridge={packMoqBridge}
                onDraftInputsChange={
                  isContributorMode || isNew
                    ? (inputs) => {
                        builderDraftInputs.current = {
                          editorId: id,
                          family: resolveDisplayFamilyKey(form),
                          inputs,
                        };
                      }
                    : undefined
                }
              />
            </TabsContent>

            <TabsContent value="uom" className="product-edit-step-panel space-y-6">
              <div className="card-elevated p-6 space-y-5">
                <div>
                  <h2 className="font-display text-xl mb-1">Unit of measure</h2>
                  <p className="text-xs text-muted-foreground">
                    Define the base selling and pricing unit before packing and MOQ.
                  </p>
                </div>

                <div className="grid sm:grid-cols-3 gap-4">
                  <Field
                    target="primary-uom"
                    label="Primary UOM"
                    help="The unit this product is sold and priced in. It fills automatically when you choose a pack below, and you can still change it."
                  >
                    <GovSelect
                      ariaLabel="Primary UOM"
                      value={form.primary_uom}
                      options={UOM_OPTIONS}
                      onPick={(v) => onUomChange("primary_uom", "price_basis", v)}
                      normalize={normaliseUomLabel}
                    />
                  </Field>
                  <Field label="B2B UOM">
                    <GovSelect
                      ariaLabel="B2B UOM"
                      value={form.b2b_uom}
                      options={UOM_OPTIONS}
                      onPick={(v) => onUomChange("b2b_uom", "b2b_price_basis", v)}
                      normalize={normaliseUomLabel}
                    />
                  </Field>
                  <Field label="Retail UOM">
                    <GovSelect
                      ariaLabel="Retail UOM"
                      value={form.retail_uom}
                      options={UOM_OPTIONS}
                      onPick={(v) => onUomChange("retail_uom", "retail_price_basis", v)}
                      normalize={normaliseUomLabel}
                    />
                  </Field>

                  <div className="sm:col-span-3 rounded-md border bg-muted/30 p-3 text-xs text-muted-foreground">
                    <div>
                      Prices are quoted{" "}
                      <span className="font-medium text-foreground">{form.price_basis || "—"}</span>{" "}
                      (general) ·{" "}
                      <span className="font-medium text-foreground">
                        {form.b2b_price_basis || "—"}
                      </span>{" "}
                      (B2B) ·{" "}
                      <span className="font-medium text-foreground">
                        {form.retail_price_basis || "—"}
                      </span>{" "}
                      (retail). These follow the units above automatically.
                    </div>
                    <details className="mt-2">
                      <summary className="cursor-pointer">Edit price basis manually</summary>
                      <div className="mt-2 grid sm:grid-cols-3 gap-3">
                        <Field label="Price basis">
                          <Input
                            aria-label="Price basis"
                            value={form.price_basis ?? ""}
                            onChange={(e) => set("price_basis", e.target.value)}
                            placeholder="per kg / per pc / per 100g"
                          />
                        </Field>
                        <Field label="B2B price basis">
                          <Input
                            aria-label="B2B price basis"
                            value={form.b2b_price_basis ?? ""}
                            onChange={(e) => set("b2b_price_basis", e.target.value)}
                            placeholder="per kg"
                          />
                        </Field>
                        <Field label="Retail price basis">
                          <Input
                            aria-label="Retail price basis"
                            value={form.retail_price_basis ?? ""}
                            onChange={(e) => set("retail_price_basis", e.target.value)}
                            placeholder="per pc / per 100g"
                          />
                        </Field>
                      </div>
                    </details>
                  </div>

                  <div className="sm:col-span-3 space-y-2">
                    <Field
                      label="Unit conversion note"
                      hint="Built automatically from the verified values below."
                    >
                      <Input
                        aria-label="Unit conversion note"
                        readOnly
                        value={
                          composeConversionNote(autoConversionNote, "") || "Nothing to convert yet"
                        }
                        className="bg-muted/40"
                      />
                    </Field>
                    <Field label="Special conversion instructions (optional)">
                      <Input
                        aria-label="Special conversion instructions"
                        value={form.unit_conversion_special ?? ""}
                        onChange={(e) => set("unit_conversion_special", e.target.value)}
                        placeholder="Only if something unusual applies, e.g. sold by weight after boxing"
                      />
                    </Field>
                  </div>

                  <Field
                    label="Pieces per kg"
                    help="How many pieces make 1 kg. Enter this OR grams per piece — the other fills itself (1000 ÷ value). Only sweets sold loose by weight need it."
                  >
                    <Input
                      aria-label="Pieces per kg"
                      type="number"
                      value={form.pieces_per_kg ?? ""}
                      onChange={(e) => onReciprocalEdit("pieces_per_kg", e.target.value)}
                      placeholder="55"
                    />
                  </Field>
                  <Field
                    label="Approx. piece weight (g)"
                    help="Weight of one piece in grams. Enter this OR pieces per kg — the other fills itself."
                  >
                    <Input
                      aria-label="Approx. piece weight (g)"
                      type="number"
                      value={form.approximate_piece_weight_g ?? ""}
                      onChange={(e) =>
                        onReciprocalEdit("approximate_piece_weight_g", e.target.value)
                      }
                      placeholder="18"
                    />
                  </Field>
                  {recipConflict && (
                    <p role="alert" className="sm:col-span-3 text-xs text-destructive">
                      {recipConflict}
                    </p>
                  )}
                </div>
              </div>

              <div className="card-elevated p-6 space-y-5">
                <div>
                  <h2 className="font-display text-xl mb-1">Primary Packing</h2>
                  <p className="text-xs text-muted-foreground">
                    Defines what one primary pack contains before MOQ is calculated.
                  </p>
                </div>

                <div className="grid sm:grid-cols-4 gap-4">
                  <Field
                    target="primary-pack"
                    label="Primary Pack Type"
                    help="The sellable pack, e.g. Jar or Box. Choosing it fills Pack UOM, Primary/B2B/Retail UOM, pricing unit and suggested MOQ/increment — all still editable."
                  >
                    <GovSelect
                      ariaLabel="Primary Pack Type"
                      value={form.primary_pack_type}
                      onPick={(v: string) => {
                        const mappedUom = primaryPackTypeToUom(v);

                        if (v === "NA") {
                          const cleared: Record<string, unknown> = {
                            primary_pack_type: v,
                            primary_pack_uom: "",
                            qty_per_pack: "",
                            qty_content_uom: "",
                            pcs_per_pack: "",
                          };
                          const packMoq = [
                            "box",
                            "pack",
                            "jar",
                            "carton",
                            "tray",
                            "basket",
                            "packet",
                            "tub",
                          ];
                          if (packMoq.includes(String(form.moq_uom ?? ""))) {
                            cleared.moq_uom = "";
                            cleared.moq_value = "";
                          }
                          if (packMoq.includes(String(form.increment_uom ?? ""))) {
                            cleared.increment_uom = "";
                            cleared.increment_value = "";
                          }
                          patch(cleared);
                          return;
                        }

                        const derived = derivePackDefaults({
                          primary_pack_type: v,
                          qty_per_pack: form.qty_per_pack,
                        });
                        const filled = derived ? fillBlankOnly(form, derived) : {};
                        // Price bases follow the UOM each channel will actually end up with.
                        for (const [basisKey, uomKey] of [
                          ["price_basis", "primary_uom"],
                          ["b2b_price_basis", "b2b_uom"],
                          ["retail_price_basis", "retail_uom"],
                        ] as const) {
                          delete filled[basisKey];
                          const basisBlank = String(form[basisKey] ?? "").trim() === "";
                          const effectiveUom = String(filled[uomKey] ?? form[uomKey] ?? "").trim();
                          if (basisBlank && effectiveUom) filled[basisKey] = `per ${effectiveUom}`;
                        }
                        const nextPackUom = mappedUom || form.primary_pack_uom || "";
                        patch({
                          ...filled,
                          primary_pack_type: v,
                          primary_pack_uom: nextPackUom,
                          moq_uom: form.moq_uom || mappedUom,
                          increment_uom: form.increment_uom || mappedUom,
                          ...patchMoqUomsOnPackUomChange(
                            form,
                            String(form.primary_pack_uom ?? ""),
                            nextPackUom,
                          ),
                        });
                      }}
                      options={PRIMARY_PACK_TYPES}
                    />
                  </Field>

                  <Field label="Pack UOM">
                    <GovSelect
                      ariaLabel="Pack UOM"
                      value={form.primary_pack_uom}
                      onPick={(v: string) =>
                        patch({
                          primary_pack_uom: v,
                          ...patchMoqUomsOnPackUomChange(
                            form,
                            String(form.primary_pack_uom ?? ""),
                            v,
                          ),
                        })
                      }
                      options={PACK_UOM_OPTIONS}
                      normalize={normaliseUomLabel}
                    />
                  </Field>

                  <Field label="Qty per Pack">
                    <Input
                      aria-label="Qty per Pack"
                      type="number"
                      value={form.qty_per_pack ?? ""}
                      onChange={(e) => patch(fullEditorQuantityPatch(form, e.target.value))}
                      placeholder="6"
                    />
                  </Field>

                  <Field label="Qty Content UOM">
                    <GovSelect
                      ariaLabel="Qty Content UOM"
                      strict
                      onPending={(label) => addPending("qty_content_uom", label)}
                      value={form.qty_content_uom}
                      onPick={(v: string) =>
                        patch({
                          qty_content_uom: v,
                          ...(String(form.qty_per_pack ?? "").trim()
                            ? fullEditorQuantityPatch(
                                { ...form, qty_content_uom: v },
                                String(form.qty_per_pack),
                              )
                            : {}),
                        })
                      }
                      options={CONTENT_UOM_OPTIONS}
                    />
                  </Field>
                </div>

                <div className="rounded-md border bg-muted/30 p-3 text-xs text-muted-foreground">
                  {primaryPackPreview ? (
                    <>
                      Primary Pack:{" "}
                      <span className="font-medium text-foreground">{primaryPackPreview}</span>
                    </>
                  ) : (
                    <>
                      Example: <span className="font-medium text-foreground">1 box = 6 pcs</span>,{" "}
                      <span className="font-medium text-foreground">1 jar = 500 grams</span>,{" "}
                      <span className="font-medium text-foreground">1 tray = 24 pcs</span>
                    </>
                  )}
                </div>

                {primaryPackTypeNeedsUom && (
                  <div className="rounded-lg border border-warning/40 bg-warning/10 p-3 text-xs flex gap-2 items-start">
                    <AlertTriangle className="h-4 w-4 mt-0.5 text-warning" />
                    <div>Pack UOM is required for Primary Packing.</div>
                  </div>
                )}

                {qtyContentUomMissing && (
                  <div className="rounded-lg border border-warning/40 bg-warning/10 p-3 text-xs flex gap-2 items-start">
                    <AlertTriangle className="h-4 w-4 mt-0.5 text-warning" />
                    <div>Qty Content UOM is required to complete Primary Packing.</div>
                  </div>
                )}

                {cls === "ready_pack" && (
                  <div className="rounded-md border border-accent/30 bg-accent-soft/30 p-3 text-xs text-muted-foreground">
                    Ready packs use Internal BOM: food material + box/jar/tray/cavity/label/ribbon.
                  </div>
                )}

                {cls === "bulk_loose_product" && (
                  <div className="rounded-md border bg-muted/30 p-3 text-xs text-muted-foreground">
                    For loose bulk products, Primary Packing can remain NA unless the item is sold
                    in a fixed pack.
                  </div>
                )}
              </div>

              <div className="card-elevated p-6 space-y-5">
                <div>
                  <h2 className="font-display text-xl mb-1">MOQ & increment</h2>
                  <p className="text-xs text-muted-foreground">
                    MOQ must be based on the sellable pack unit after Primary Packing is defined.
                  </p>
                </div>

                {primaryPackPreview && (
                  <div className="rounded-md border bg-muted/30 p-3 text-xs text-muted-foreground">
                    {primaryPackPreview}. Example: MOQ 6 {form.primary_pack_uom}s means minimum 6
                    primary packs.
                  </div>
                )}

                {moqPackingWarning && (
                  <div className="rounded-lg border border-warning/40 bg-warning/10 p-3 text-xs flex gap-2 items-start">
                    <AlertTriangle className="h-4 w-4 mt-0.5 text-warning" />
                    <div>{moqPackingWarning}</div>
                  </div>
                )}

                {moqUomMismatch && !moqPackingWarning && (
                  <div className="rounded-lg border border-warning/40 bg-warning/10 p-3 text-xs flex gap-2 items-start">
                    <AlertTriangle className="h-4 w-4 mt-0.5 text-warning" />
                    <div>
                      MOQ UOM and Increment UOM should normally match unless a conversion rule is
                      defined.
                    </div>
                  </div>
                )}

                <div className="grid sm:grid-cols-3 gap-4">
                  <Field
                    target="moq-rule"
                    label="MOQ rule type"
                    help="MOQ = minimum order quantity. Pick how the minimum is counted (e.g. packs or kg)."
                  >
                    <Select
                      label="MOQ rule type"
                      value={form.moq_rule_type}
                      onChange={(v: string) => set("moq_rule_type", v)}
                      options={MOQ_RULE_TYPES}
                    />
                  </Field>
                  <Field target="moq-value" label="MOQ value">
                    <Input
                      aria-label="MOQ value"
                      type="number"
                      value={form.moq_value ?? ""}
                      onChange={(e) => set("moq_value", e.target.value)}
                      placeholder="1"
                    />
                  </Field>
                  <Field target="moq-uom" label="MOQ UOM">
                    <GovSelect
                      ariaLabel="MOQ UOM"
                      value={form.moq_uom}
                      onPick={(v: string) => set("moq_uom", v)}
                      options={PACK_UOM_OPTIONS}
                      normalize={normaliseUomLabel}
                    />
                  </Field>
                  <Field label="Increment value">
                    <Input
                      aria-label="Increment value"
                      type="number"
                      value={form.increment_value ?? ""}
                      onChange={(e) => set("increment_value", e.target.value)}
                      placeholder="1"
                    />
                  </Field>
                  <Field target="increment-uom" label="Increment UOM">
                    <GovSelect
                      ariaLabel="Increment UOM"
                      value={form.increment_uom}
                      onPick={(v: string) => set("increment_uom", v)}
                      options={PACK_UOM_OPTIONS}
                      normalize={normaliseUomLabel}
                    />
                  </Field>
                  <Field label="Dispatch minimum value">
                    <Input
                      aria-label="Dispatch minimum value"
                      type="number"
                      value={form.dispatch_min_qty ?? ""}
                      onChange={(e) => set("dispatch_min_qty", e.target.value)}
                      placeholder="1"
                    />
                  </Field>
                  <Field label="Dispatch minimum UOM">
                    <GovSelect
                      ariaLabel="Dispatch minimum UOM"
                      value={form.dispatch_min_uom}
                      onPick={(v: string) => set("dispatch_min_uom", v)}
                      options={PACK_UOM_OPTIONS}
                      normalize={normaliseUomLabel}
                    />
                  </Field>
                  <Field
                    label="Packs per master carton"
                    help="How many sellable primary packs fit one master carton. Also shown in Product Builder after the product is saved."
                  >
                    <Input
                      aria-label="Packs per master carton"
                      inputMode="numeric"
                      value={form.packs_per_master_carton ?? ""}
                      onChange={(e) => set("packs_per_master_carton", e.target.value)}
                      placeholder="e.g. 16"
                    />
                  </Field>
                  {String(form.moq_text ?? "").trim() !== "" && (
                    <p className="sm:col-span-3 text-xs text-muted-foreground">
                      Earlier MOQ note kept on record: “{form.moq_text}”
                    </p>
                  )}
                  <Field
                    target="lead-time"
                    label="Lead time (days)"
                    hint="Days needed before this product can be dispatched. Component lead times are entered in the BOM."
                  >
                    <Input
                      aria-label="Lead time (days)"
                      type="number"
                      min={1}
                      value={form.lead_time_days ?? ""}
                      onChange={(e) => set("lead_time_days", e.target.value)}
                      placeholder="e.g. 7"
                    />
                  </Field>
                </div>
              </div>
            </TabsContent>

            {!isNew && (
              <TabsContent value="media" className="product-edit-step-panel space-y-6">
                <p className="type-meta text-muted-foreground">
                  {HERO_STUDIO_CAPTURE_CONTRACT.summary}
                </p>
                <div id="hero" tabIndex={-1}>
                  <ProductMediaUploader
                    productId={savedProductId}
                    productSku={form.sku}
                    variant={isTestingMediaGovernance() ? "hero-only" : "full"}
                    currentHero={resolveProductHeroUrl({
                      hero_image_url: form.hero_image_url,
                      image_url: form.image_url,
                    })}
                  />
                </div>
                <PaVisualSopPanel
                  sku={String(form.sku ?? "")}
                  productId={savedProductId}
                  value={(form.pa_visual_sop as PaVisualSopPayload | null) ?? null}
                  onChange={(next) => set("pa_visual_sop", next)}
                />
              </TabsContent>
            )}

            {showPrivateLabel && (
              <TabsContent value="private_label" className="space-y-6">
                <div className="card-elevated p-6 space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h2 className="font-display text-xl">Private label</h2>
                      <p className="text-xs text-muted-foreground">
                        Example: Private label allowed above 500 pcs. ₹10/pc label cost charged
                        upfront.
                      </p>
                    </div>
                    <Switch
                      aria-label="Private label allowed"
                      checked={!!form.private_label_allowed}
                      onCheckedChange={(v) => set("private_label_allowed", v)}
                    />
                  </div>

                  {form.private_label_allowed && (
                    <div className="grid sm:grid-cols-2 gap-4">
                      <Field target="private-moq" label="Private label MOQ">
                        <Input
                          aria-label="Private label MOQ"
                          type="number"
                          value={form.private_label_moq ?? ""}
                          onChange={(e) => set("private_label_moq", e.target.value)}
                          placeholder="500"
                        />
                      </Field>
                      <Field label="Private label MOQ UOM">
                        <Select
                          label="Private label MOQ UOM"
                          value={form.private_label_moq_uom}
                          onChange={(v: string) => set("private_label_moq_uom", v)}
                          options={PACK_UOM_OPTIONS}
                        />
                      </Field>
                      <Field label="Cost per unit (₹)">
                        <Input
                          aria-label="Cost per unit (₹)"
                          type="number"
                          value={form.private_label_cost_per_unit ?? ""}
                          onChange={(e) => set("private_label_cost_per_unit", e.target.value)}
                          placeholder="10"
                        />
                      </Field>
                      <Field label="Upfront cost (₹)">
                        <Input
                          aria-label="Upfront cost (₹)"
                          type="number"
                          value={form.private_label_upfront_cost ?? ""}
                          onChange={(e) => set("private_label_upfront_cost", e.target.value)}
                          placeholder="5000"
                        />
                      </Field>
                    </div>
                  )}
                </div>
              </TabsContent>
            )}

            {showCustomization && (
              <TabsContent value="customisation" className="space-y-6">
                <div className="card-elevated p-6 space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h2 className="font-display text-xl">Customisation</h2>
                      <p className="text-xs text-muted-foreground">
                        Example: Logo sticker, ribbon color, greeting card message, client branding.
                      </p>
                    </div>
                    <Switch
                      aria-label="Customisation allowed"
                      checked={!!form.customization_allowed}
                      onCheckedChange={(v) => set("customization_allowed", v)}
                    />
                  </div>

                  {cls === "gift_hamper" && (
                    <div className="rounded-md border border-accent/30 bg-accent-soft/30 p-3 text-xs text-muted-foreground">
                      Hampers use Hamper BOM: ready packs + loose products + packaging/accessories.
                    </div>
                  )}

                  {form.customization_allowed && (
                    <>
                      <Field
                        label="Customization type (multi-select)"
                        hint="Suggested — please review"
                      >
                        <div className="flex flex-wrap gap-2">
                          {CUSTOMIZATION_TYPES.map((t) => {
                            const selected = (form.customization_types || []).includes(t);

                            return (
                              <button
                                key={t}
                                type="button"
                                className={`rounded-full border px-3 py-1 text-xs ${
                                  selected ? "bg-accent text-accent-foreground" : "bg-background"
                                }`}
                                onClick={() => {
                                  const next = selected
                                    ? (form.customization_types || []).filter(
                                        (x: string) => x !== t,
                                      )
                                    : [...(form.customization_types || []), t];

                                  set("customization_types", next);
                                }}
                              >
                                {t}
                              </button>
                            );
                          })}
                        </div>
                      </Field>

                      <Field label="Customisation note">
                        <Textarea
                          aria-label="Customisation note"
                          rows={3}
                          value={form.customization_note ?? ""}
                          onChange={(e) => set("customization_note", e.target.value)}
                          placeholder="Example: Logo sticker, ribbon color, greeting card message, client branding."
                        />
                      </Field>

                      <Field label="Customisation caution">
                        <Textarea
                          aria-label="Customisation caution"
                          rows={3}
                          value={form.customization_caution ?? ""}
                          onChange={(e) => set("customization_caution", e.target.value)}
                          className="bg-warning/10 underline decoration-warning underline-offset-2 font-medium"
                        />
                      </Field>
                    </>
                  )}
                </div>
              </TabsContent>
            )}

            <TabsContent value="dimensions" className="product-edit-step-panel space-y-6">
              <div className="card-elevated p-6 space-y-5">
                <div>
                  <h2 className="font-display text-xl mb-1">Carton / Master Carton logic</h2>
                  <p className="text-xs text-muted-foreground">
                    Carton logic belongs to master packing / Central App. Keep it as a simple
                    reference here.
                  </p>
                </div>

                {!isContributorMode && (
                  <>
                    <div className="flex items-center justify-between">
                      <Label>Fixed carton required</Label>
                      <Switch
                        aria-label="Fixed carton required"
                        checked={!!form.fixed_carton_required}
                        onCheckedChange={(v) => set("fixed_carton_required", v)}
                      />
                    </div>

                    <div className="grid sm:grid-cols-3 gap-4">
                      <Field label="Carton qty">
                        <Input
                          id="carton-qty"
                          aria-label="Carton qty"
                          type="number"
                          value={form.carton_qty ?? ""}
                          onChange={(e) => set("carton_qty", e.target.value)}
                          placeholder="50"
                        />
                      </Field>
                      <Field label="Carton UOM">
                        <GovSelect
                          ariaLabel="Carton UOM"
                          value={form.carton_uom}
                          onPick={(v: string) => set("carton_uom", v)}
                          options={PACK_UOM_OPTIONS}
                          normalize={normaliseUomLabel}
                        />
                      </Field>
                      <Field label="Master carton qty">
                        <Input
                          aria-label="Master carton qty"
                          type="number"
                          value={form.master_carton_qty ?? ""}
                          onChange={(e) => set("master_carton_qty", e.target.value)}
                          placeholder="6"
                        />
                      </Field>
                      <Field label="Master carton UOM">
                        <GovSelect
                          ariaLabel="Master carton UOM"
                          value={form.master_carton_uom}
                          onPick={(v: string) => set("master_carton_uom", v)}
                          options={PACK_UOM_OPTIONS}
                          normalize={normaliseUomLabel}
                        />
                      </Field>
                      {cartonConfigActive && (
                        <div
                          id="carton-dimensions"
                          tabIndex={-1}
                          className="sm:col-span-3 border-t border-border/50 pt-3 space-y-2"
                        >
                          <div className="flex items-center gap-1">
                            <p className="text-sm font-medium">Shipping Carton Dimensions (cm)</p>
                            <HelpTip
                              label="Shipping carton dimensions"
                              text="Outer size of the shipping carton, not the product itself. Product size lives in Dimensions & Material. CBM is calculated for you."
                            />
                          </div>
                          <div className="grid grid-cols-3 gap-3">
                            {(
                              [
                                ["carton_l_cm", "Length"],
                                ["carton_w_cm", "Width"],
                                ["carton_h_cm", "Height"],
                              ] as const
                            ).map(([key, label]) => (
                              <Field key={key} label={`Carton ${label} (cm)`}>
                                <Input
                                  aria-label={`Carton ${label} (cm)`}
                                  type="number"
                                  min={0}
                                  step="0.1"
                                  value={form[key] ?? ""}
                                  onChange={(e) => set(key, e.target.value)}
                                />
                              </Field>
                            ))}
                          </div>
                          <p className="text-xs text-muted-foreground">
                            CBM:{" "}
                            <span className="font-medium text-foreground">
                              {cartonCbmPreview != null
                                ? `${cartonCbmPreview} m³`
                                : "enter all three sizes"}
                            </span>{" "}
                            = (L × W × H) ÷ 1,000,000
                          </p>
                        </div>
                      )}
                      <div className="sm:col-span-3">
                        <Field label="Carton logic note">
                          <Input
                            aria-label="Carton logic note"
                            value={form.carton_logic ?? ""}
                            onChange={(e) => set("carton_logic", e.target.value)}
                            placeholder="Example: Sold only in closed carton of 50 pcs."
                          />
                        </Field>
                      </div>
                    </div>
                  </>
                )}
              </div>

              {!isContributorMode && (
                <div id="export-logistics" tabIndex={-1} className="card-elevated p-6 space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h2 className="font-display text-xl">Export Logistics</h2>
                      <p className="text-xs text-muted-foreground">
                        Only needed when this product is sold for export.
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Label htmlFor="export-enabled" className="text-xs">
                        Sold for export
                      </Label>
                      <Switch
                        id="export-enabled"
                        checked={exportEnabled}
                        onCheckedChange={setExportEnabled}
                      />
                    </div>
                  </div>
                  {exportEnabled && (
                    <div className="grid sm:grid-cols-3 gap-4">
                      <div className="sm:col-span-3 flex items-center gap-1">
                        <p className="text-sm font-medium">Pallet metadata</p>
                        <HelpTip
                          label="Export pallet fields"
                          text="Record only confirmed physical pallet quantities. Case and master-carton counts are independent, and a pallet type is required when either count is entered."
                        />
                      </div>
                      <Field label="Case cartons per pallet">
                        <Input
                          aria-label="Case cartons per pallet"
                          type="number"
                          min={1}
                          max={10000}
                          step={1}
                          value={form.cartons_per_pallet ?? ""}
                          onChange={(e) => set("cartons_per_pallet", e.target.value)}
                          placeholder="Actual quantity"
                        />
                      </Field>
                      <Field label="Master cartons per pallet">
                        <Input
                          aria-label="Master cartons per pallet"
                          type="number"
                          min={1}
                          max={10000}
                          step={1}
                          value={form.master_cartons_per_pallet ?? ""}
                          onChange={(e) => set("master_cartons_per_pallet", e.target.value)}
                          placeholder="Actual quantity"
                        />
                      </Field>
                      <Field label="Pallet UOM / type">
                        <Input
                          aria-label="Pallet UOM / type"
                          value={form.pallet_uom ?? ""}
                          onChange={(e) => set("pallet_uom", e.target.value)}
                          maxLength={64}
                          placeholder="Specify actual pallet type"
                        />
                      </Field>
                    </div>
                  )}
                </div>
              )}

              <div className="card-elevated p-6 space-y-4">
                <div>
                  <h2 className="font-display text-xl mb-1">Dimensions & material</h2>
                  <p className="text-xs text-muted-foreground">
                    Example: L 22 cm × W 18 cm × H 6 cm.
                  </p>
                </div>

                <div className="grid sm:grid-cols-3 gap-4">
                  <Field label="Length (cm)">
                    <Input
                      aria-label="Length (cm)"
                      type="number"
                      value={form.dimension_l_cm ?? ""}
                      onChange={(e) => set("dimension_l_cm", e.target.value)}
                      placeholder="22"
                    />
                  </Field>
                  <Field label="Width (cm)">
                    <Input
                      aria-label="Width (cm)"
                      type="number"
                      value={form.dimension_w_cm ?? ""}
                      onChange={(e) => set("dimension_w_cm", e.target.value)}
                      placeholder="18"
                    />
                  </Field>
                  <Field label="Height (cm)">
                    <Input
                      aria-label="Height (cm)"
                      type="number"
                      value={form.dimension_h_cm ?? ""}
                      onChange={(e) => set("dimension_h_cm", e.target.value)}
                      placeholder="6"
                    />
                  </Field>
                  <Field label="Material type">
                    <Input
                      aria-label="Material type"
                      value={form.material_type ?? ""}
                      onChange={(e) => set("material_type", e.target.value)}
                      placeholder="Acrylic / Kraft / Velvet"
                    />
                  </Field>
                  <div className="sm:col-span-2">
                    <Field label="Colour / finish notes">
                      <Input
                        aria-label="Colour / finish notes"
                        value={form.color_finish_notes ?? ""}
                        onChange={(e) => set("color_finish_notes", e.target.value)}
                        placeholder="Matte gold, transparent lid"
                      />
                    </Field>
                  </div>
                  {derivedCbmPreview != null && (
                    <div className="sm:col-span-3 rounded-md border border-dashed bg-muted/30 px-3 py-2 text-xs">
                      <span className="text-muted-foreground">Derived volume (CBM): </span>
                      <span className="font-mono font-medium">{derivedCbmPreview} m³</span>
                      <p className="text-xs text-muted-foreground mt-1">
                        Calculated from L × W × H (cm). Saved on product save when all three
                        dimensions are set.
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </TabsContent>

            {showFrozen && (
              <TabsContent value="frozen" className="space-y-6">
                <div className="card-elevated p-6 space-y-4">
                  <div>
                    <h2 className="font-display text-xl mb-1">Frozen / semi-prepared</h2>
                    <p className="text-xs text-muted-foreground">
                      Example: Store at -18°C. Use within 48 hours after thawing.
                    </p>
                  </div>

                  <div className="grid sm:grid-cols-2 gap-4">
                    <Field label="Frozen shelf life (days)">
                      <Input
                        aria-label="Frozen shelf life (days)"
                        type="number"
                        value={form.frozen_shelf_life_days ?? ""}
                        onChange={(e) => set("frozen_shelf_life_days", e.target.value)}
                        placeholder="180"
                      />
                    </Field>
                    <Field label="Post-processing shelf life (days)">
                      <Input
                        aria-label="Post-processing shelf life (days)"
                        type="number"
                        value={form.post_processing_shelf_life_days ?? ""}
                        onChange={(e) => set("post_processing_shelf_life_days", e.target.value)}
                        placeholder="2"
                      />
                    </Field>
                    <Field label="Temperature requirement">
                      <Input
                        aria-label="Temperature requirement"
                        value={form.temperature_requirement ?? ""}
                        onChange={(e) => set("temperature_requirement", e.target.value)}
                        placeholder="-18°C"
                      />
                    </Field>
                    <Field label="Thawing instruction">
                      <Input
                        aria-label="Thawing instruction"
                        value={form.thawing_instruction ?? ""}
                        onChange={(e) => set("thawing_instruction", e.target.value)}
                        placeholder="Thaw at 4°C overnight"
                      />
                    </Field>
                  </div>
                </div>
              </TabsContent>
            )}

            {showBom && (
              <TabsContent value="bom" className="space-y-6">
                {expectedBomType && (
                  <div className="rounded-md border bg-muted/30 p-3 text-xs text-muted-foreground">
                    Expected BOM type:{" "}
                    <span className="font-medium text-foreground">
                      {expectedBomType === "hamper_bom" ? "Hamper BOM" : "Internal BOM"}
                    </span>
                  </div>
                )}

                {isNew ? (
                  <div className="card-elevated p-6">
                    <h2 className="font-display text-xl mb-2">BOM will be added after save</h2>
                    <p className="text-sm text-muted-foreground">
                      Save this product first, then add Internal BOM / Hamper BOM.
                    </p>
                  </div>
                ) : (
                  <BomBuilder
                    parentId={savedProductId}
                    productClass={form.product_class}
                    bomRequired={isPackingAssembly || !!form.bom_required}
                  />
                )}
              </TabsContent>
            )}

            {!isNew && (
              <TabsContent value="channels" className="space-y-6">
                <div id="channel-moq" tabIndex={-1}>
                  <ChannelMoqRules
                    productId={savedProductId}
                    product={form}
                    onRulesChange={() => {
                      if (id) void loadChannelAuthority(id);
                    }}
                  />
                  <ChannelPricingRules
                    productId={savedProductId}
                    product={form}
                    onRulesChange={() => {
                      if (id) void loadChannelAuthority(id);
                    }}
                  />
                </div>
              </TabsContent>
            )}

            <TabsContent value="compliance" className="space-y-6">
              <LabelReadinessPanel
                readiness={labelReadiness}
                packagingLabelReadiness={packagingLabelReadiness}
              />

              <ComplianceAiPanel
                form={form}
                roles={roles}
                metaMap={complianceMetaMap}
                setMetaMap={setComplianceMetaMap}
              />

              <div className="card-elevated p-6">
                <h2 className="font-display text-xl mb-4">Pack & shelf</h2>

                <div className="grid sm:grid-cols-3 gap-4">
                  <Field label="Pack size">
                    <Input
                      aria-label="Pack size"
                      value={form.pack_size ?? ""}
                      onChange={(e) => set("pack_size", e.target.value)}
                      placeholder="500g jar / 6 pcs box"
                    />
                  </Field>
                  <Field label="Net weight (g)">
                    <Input
                      aria-label="Net weight (g)"
                      type="number"
                      value={form.net_weight_g ?? ""}
                      onChange={(e) => patch(fullEditorWeightPatch(form, e.target.value))}
                    />
                  </Field>
                  <Field label="Gross weight (g)">
                    <Input
                      aria-label="Gross weight (g)"
                      type="number"
                      value={form.gross_weight_g ?? ""}
                      onChange={(e) => set("gross_weight_g", e.target.value)}
                    />
                  </Field>
                  <Field label="Shelf life (days)">
                    <Input
                      aria-label="Shelf life (days)"
                      type="number"
                      value={form.shelf_life_days ?? ""}
                      onChange={(e) => setComplianceField("shelf_life_days", e.target.value)}
                    />
                  </Field>

                  <div className="sm:col-span-3">
                    <Field label="Storage instructions">
                      <Textarea
                        aria-label="Storage instructions"
                        rows={2}
                        value={form.storage_instructions ?? ""}
                        onChange={(e) => setComplianceField("storage_instructions", e.target.value)}
                        placeholder="Example: Store in cool, dry place away from sunlight."
                      />
                    </Field>
                  </div>

                  <div className="sm:col-span-3">
                    <Field label="Ingredients">
                      <p className="text-xs text-muted-foreground mb-1">
                        Saved only with compliance approval.
                      </p>
                      <Textarea
                        aria-label="Ingredients"
                        rows={2}
                        value={form.ingredients ?? ""}
                        onChange={(e) => setComplianceField("ingredients", e.target.value)}
                        placeholder="Example: Cashew, sugar, clarified butter, filo pastry."
                      />
                    </Field>
                  </div>

                  <div className="sm:col-span-3">
                    <Field label="Allergen warnings">
                      <p className="text-xs text-muted-foreground mb-1">
                        Saved only with compliance approval.
                      </p>
                      <Textarea
                        aria-label="Allergen warnings"
                        rows={2}
                        value={form.allergen_warnings ?? ""}
                        onChange={(e) => setComplianceField("allergen_warnings", e.target.value)}
                        placeholder="Example: Contains nuts, gluten, dairy."
                      />
                    </Field>
                  </div>

                  <div className="sm:col-span-3">
                    <Field label="Nutritional information">
                      <p className="text-xs text-muted-foreground mb-1">
                        {isContributorMode
                          ? "Draft only — submitted for compliance approval before product persistence."
                          : "Saved only with compliance approval."}
                      </p>
                      <Textarea
                        aria-label="Nutritional information"
                        rows={3}
                        value={
                          typeof form.nutritional_info === "string"
                            ? form.nutritional_info
                            : JSON.stringify(form.nutritional_info ?? "", null, 2)
                        }
                        onChange={(e) => setComplianceField("nutritional_info", e.target.value)}
                      />
                    </Field>
                  </div>
                </div>
              </div>

              <div className="card-elevated p-6">
                <h2 className="font-display text-xl mb-4">Tax & pricing (legacy)</h2>
                <p className="text-xs text-muted-foreground mb-3">
                  Channel-wise pricing comes in the next batch. These fields stay for backward
                  compatibility.
                </p>

                <div className="grid sm:grid-cols-3 gap-4">
                  <Field label="HSN">
                    <Input
                      aria-label="HSN"
                      value={form.hsn_code ?? ""}
                      onChange={(e) => setComplianceField("hsn_code", e.target.value)}
                    />
                  </Field>
                  <Field label="GST %">
                    <Input
                      aria-label="GST %"
                      type="number"
                      value={form.gst_rate ?? ""}
                      onChange={(e) => setComplianceField("gst_rate", e.target.value)}
                    />
                  </Field>
                  <Field label="Currency">
                    <Input
                      aria-label="Currency"
                      value={form.currency ?? "INR"}
                      onChange={(e) => set("currency", e.target.value)}
                    />
                  </Field>
                  <Field target="mrp" label="MRP">
                    <Input
                      aria-label="MRP"
                      type="number"
                      className="tabular-nums"
                      value={form.mrp ?? ""}
                      onChange={(e) => set("mrp", e.target.value)}
                    />
                  </Field>
                  <Field target="b2b-price" label="B2B price">
                    <Input
                      aria-label="B2B price"
                      type="number"
                      className="tabular-nums"
                      value={form.b2b_price ?? ""}
                      onChange={(e) => set("b2b_price", e.target.value)}
                    />
                  </Field>
                  <Field target="export-price" label="Export price">
                    <Input
                      aria-label="Export price"
                      type="number"
                      className="tabular-nums"
                      value={form.export_price ?? ""}
                      onChange={(e) => set("export_price", e.target.value)}
                    />
                  </Field>
                </div>
              </div>
            </TabsContent>

            <TabsContent value="ops" className="space-y-6">
              <div className="card-elevated p-6 space-y-4">
                <Field label="Pricing notes">
                  <Textarea
                    aria-label="Pricing notes"
                    rows={3}
                    value={form.pricing_notes ?? ""}
                    onChange={(e) => set("pricing_notes", e.target.value)}
                    placeholder="Example: MRP ₹1000; Bulk = MRP - 20%; Wholesale = MRP - 30%"
                  />
                </Field>

                <Field label="Operational notes">
                  <Textarea
                    aria-label="Operational notes"
                    rows={3}
                    value={form.operational_notes ?? ""}
                    onChange={(e) => set("operational_notes", e.target.value)}
                    placeholder="Example: Supplied by 3rd Party Goods Store; required before assembly."
                  />
                </Field>

                <div className="flex items-center justify-between border-t pt-3">
                  <div>
                    <Label>BOM required</Label>
                    <div className="text-xs text-muted-foreground">
                      Auto-on for Packing & Assembly and gift hampers. Use the BOM tab to add
                      components after saving.
                    </div>
                  </div>
                  <Switch
                    aria-label="BOM required"
                    checked={isPackingAssembly || !!form.bom_required}
                    disabled={isPackingAssembly}
                    onCheckedChange={(v) => set("bom_required", v)}
                  />
                </div>
              </div>
            </TabsContent>

            {!isNew && (
              <TabsContent value="product_truth" className="space-y-6">
                <div id="truth" tabIndex={-1}>
                  <Suspense fallback={<ProductTruthTabSkeleton />}>
                    <ProductTruthAdminSection
                      form={readinessSnapshot?.authorityForm ?? form}
                      productId={id}
                      productName={form.product_name ?? ""}
                      productMediaRows={productMediaRows}
                      prices={channelPrices}
                      moqRules={channelMoqRules}
                      languageTermsRefreshKey={languageTermsRefreshKey}
                      onOpenAliasManager={() => {
                        startTransition(() => setTab("identity"));
                        requestAnimationFrame(() => {
                          document
                            .getElementById("product-language-terms")
                            ?.scrollIntoView({ behavior: "smooth" });
                        });
                      }}
                      complianceApproved={complianceApproved}
                      complianceMetaPending={complianceMetaPending}
                      onMoqRulesChange={() => {
                        if (id) void loadChannelAuthority(id);
                      }}
                    />
                  </Suspense>
                </div>
              </TabsContent>
            )}
          </Tabs>
        </div>

        <div className="space-y-6">
          {!isNew && savedProductId && (
            <ProductJourneyActions productId={savedProductId} hasUnsavedChanges={dirty} />
          )}
          <div className="card-elevated p-6 space-y-4">
            <h2 className="font-display text-xl">Status</h2>

            <div className="flex items-center justify-between">
              <Label>Active</Label>
              <Switch
                aria-label="Active"
                checked={!!form.is_active}
                onCheckedChange={(v) => set("is_active", v)}
              />
            </div>

            <div className="flex items-center justify-between">
              <Label>Catalogue-ready</Label>
              <Switch
                aria-label="Catalogue-ready"
                checked={!!form.is_catalogue_ready}
                onCheckedChange={(v) => {
                  if (v && catalogueReadySaveGate.allowed !== true) {
                    toast.error(catalogueReadyBlockedMessage(catalogueReadySaveGate));
                    return;
                  }
                  set("is_catalogue_ready", v);
                }}
              />
            </div>
            {catalogueReadySaveGate.allowed !== true && (
              <ul className="text-xs text-warning dark:text-warning space-y-0.5 list-disc pl-4">
                {catalogueReadySaveGate.blockers.map((b) => (
                  <li key={b}>{blockerAction(b)}</li>
                ))}
              </ul>
            )}

            <div className="text-xs text-muted-foreground border-t pt-3 space-y-1">
              <div>{labelStatusInfoLine(String(form.label_status ?? "draft"))}</div>
              <div>
                Media:{" "}
                <span className="font-medium text-foreground">
                  {mediaGovernanceStatusLine({
                    complete: readinessSnapshot
                      ? readinessSnapshot.readiness.dimensions.find(
                          (d) => d.dimension === "media_status",
                        )?.complete
                      : false,
                    heroUrl:
                      readinessSnapshot?.derivedHeroUrl ??
                      resolveProductHeroUrl({
                        hero_image_url: form.hero_image_url,
                        image_url: form.image_url,
                      }),
                    derivedStatus: readinessSnapshot?.derivedMediaStatus ?? form.media_status,
                  })}
                </span>
              </div>
              {readinessSnapshot && (
                <div>
                  Product Truth:{" "}
                  <span className="font-medium text-foreground">
                    {readinessSnapshot.readiness.score}/{readinessSnapshot.readiness.maxScore}
                    {readinessSnapshot.readiness.readyForCentralSync ? " · ready" : ""}
                  </span>
                </div>
              )}
            </div>
          </div>

          {!isNew && isTestingMediaGovernance() && (
            <ProductMediaUploader
              productId={savedProductId}
              productSku={form.sku}
              variant="hero-only"
              currentHero={resolveProductHeroUrl({
                hero_image_url: form.hero_image_url,
                image_url: form.image_url,
              })}
            />
          )}

          <div className="card-elevated p-6 bg-accent-soft/40">
            <div className="text-xs uppercase tracking-wider text-accent-foreground/80 mb-2">
              About the SKU
            </div>
            <p className="text-sm">
              SKU is the permanent system identity used by Oasis Central, B2B Portal, label &
              barcode tools, and all future APIs. Aliases are search helpers only — never use alias
              text as an external reference.
            </p>
          </div>
        </div>
      </div>

      {/* Room so the last fields can scroll above the fixed bar. */}
      <div aria-hidden="true" className="h-20 sm:hidden" />
      <div
        role="toolbar"
        aria-label="Editor actions"
        className="fixed inset-x-0 bottom-0 z-20 flex gap-2 border-t border-border bg-background px-3 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:hidden no-print"
      >
        <Button variant="outline" className="h-11 flex-1" onClick={leave}>
          Back
        </Button>
        <Button
          className="h-11 flex-1"
          onClick={handleSave}
          disabled={loading || productFetchPending}
        >
          {saveLabel}
        </Button>
        {nextStep && (
          <Button
            variant="secondary"
            className="h-11 flex-1"
            onClick={() => changeTab(nextStep.value)}
          >
            Next step
          </Button>
        )}
      </div>
    </>
  );
};

export default ProductEdit;
