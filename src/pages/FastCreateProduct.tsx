import { ArrowRight, Loader2, Plus, Sparkles, Trash2, Zap } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { AutoFilledNote } from "@/components/AutoFilledNote";
import { BuildMeterBar } from "@/components/BuildMeterBar";
import { CatalogueWriteModeBanner } from "@/components/CatalogueWriteModeBanner";
import { FastCreateIntakePanel } from "@/components/FastCreateIntakePanel";
import { GuidedFastCreateStepper } from "@/components/fastCreate/GuidedFastCreateStepper";
import { SuggestionField } from "@/components/fastCreate/SuggestionField";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/contexts/AuthContext";
import { sanitizeAiFragments } from "@/features/fastCreate/aiOutputSanitizer";
import {
  completeOwnedSave,
  createDraftSaveOwnership,
} from "@/features/fastCreate/draftSaveOwnership";
import {
  clearFastCreateDraft,
  emptyFastCreateDraft,
  FAST_CREATE_PRODUCT_LINES,
  type FastCreateDraftSnapshot,
  fastCreateFormPatchFromDraft,
  fastCreateMissingDraftFields,
  fastCreateReadinessCategories,
  fastCreateReadinessScore,
  isWeightBasedFastCreateCategory,
  loadFastCreateDraft,
  PACK_CONTENT_UNITS,
  type PackContentUnit,
  saveFastCreateDraft,
} from "@/features/fastCreate/fastCreateDraft";
import {
  buildHeuristicSuggestions,
  enrichSuggestionsWithAi,
  type FastCreateSuggestions,
} from "@/features/fastCreate/fastCreateSuggestions";
import {
  canLeaveGuidedStep,
  type GuidedFastCreateStepId,
  nextGuidedStep,
  previousGuidedStep,
  suggestCategoryFromDraft,
} from "@/features/fastCreate/guidedFastCreateFlow";
import {
  FAST_CREATE_SKU_BLOCK_MESSAGE,
  requireFastCreateSku,
  resolveFastCreateSubmitReceipt,
  saveFastCreateProduct,
} from "@/features/fastCreate/saveFastCreateProduct";
import { deriveShortSku } from "@/features/fastCreate/shortSku";
import { getBuildMeterStatus } from "@/features/productAuthority/buildMeter";
import {
  FAST_CREATE_SALE_TYPES,
  getSaleTypeRequirements,
  SALE_TYPES,
  type SaleType,
} from "@/features/productAuthority/saleType";
import {
  archetypeForCategoryKey,
  cascadeDefaults,
} from "@/features/productBuilder/archetypeCascade";
import type { ProductBuilderForm } from "@/features/productBuilder/contract";
import { ProductBuilderPanel } from "@/features/productBuilder/ProductBuilderPanel";
import type { FastCreateCategoryKey } from "@/features/productDefaults/categoryDefaults";
import { CATEGORY_PREFEED_DISCLAIMER } from "@/features/productDefaults/categoryPrefeed";
import { supabase } from "@/integrations/supabase/client";
import { fetchActiveSkuCodeRules, type SkuCodeRule } from "@/lib/skuCodeRules";
import { cn } from "@/lib/utils";

/** Sentinel for "the correct packaging is not in the taxonomy yet" — never a real code. */
const PACKAGING_MISSING_SENTINEL = "__missing__";

const FastCreateProduct = () => {
  const nav = useNavigate();
  const { roles } = useAuth();
  const [draft, setDraft] = useState<FastCreateDraftSnapshot>(emptyFastCreateDraft());
  // Always the latest draft, so an async handler can tell whether the inputs it started with
  // changed while it was waiting (a render closure would still show the old values).
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [builderForm, setBuilderForm] = useState<ProductBuilderForm>({});
  const builderArchetype = archetypeForCategoryKey(draft.categoryKey);
  useEffect(() => {
    // Archetype cascade fills only still-empty builder fields; operator input always wins.
    setBuilderForm((prev) => {
      const patch = cascadeDefaults(builderArchetype, null, prev as Record<string, unknown>);
      const next: ProductBuilderForm = { ...prev };
      if (typeof patch.dietary_type === "string")
        next.dietary_type = patch.dietary_type as ProductBuilderForm["dietary_type"];
      if (typeof patch.usage_scope === "string")
        next.usage_scope = patch.usage_scope as ProductBuilderForm["usage_scope"];
      if (Array.isArray(patch.storage_modes))
        next.storage_modes = patch.storage_modes as ProductBuilderForm["storage_modes"];
      return next;
    });
  }, [builderArchetype]);
  // Which in-flight save (if any) still owns the active draft. Invalidated on discard,
  // draft replacement and unmount so a stale save can never clear or leave a new draft.
  const [saveOwnership] = useState(createDraftSaveOwnership);
  const [skuError, setSkuError] = useState<string | null>(null);
  const [pendingNavPath, setPendingNavPath] = useState<string | null>(null);
  const [discardConfirmOpen, setDiscardConfirmOpen] = useState(false);
  const [restoredFromDraft, setRestoredFromDraft] = useState(false);
  const [packagingRules, setPackagingRules] = useState<SkuCodeRule[]>([]);
  const [packagingRulesError, setPackagingRulesError] = useState<string | null>(null);
  const [guidedStep, setGuidedStep] = useState<GuidedFastCreateStepId>("capture");
  // Why Continue was refused, shown beside the button until the draft changes.
  const [stepError, setStepError] = useState<{
    draft: FastCreateDraftSnapshot;
    message: string;
  } | null>(null);
  const [categorySuggestion, setCategorySuggestion] = useState<FastCreateCategoryKey | null>(null);
  const [categorySuggestionAccepted, setCategorySuggestionAccepted] = useState(false);
  const [_categorySuggestionEditing, setCategorySuggestionEditing] = useState(false);
  const [addOptionOpen, setAddOptionOpen] = useState(false);
  const [newOptionCode, setNewOptionCode] = useState("");
  const [newOptionLabel, setNewOptionLabel] = useState("");
  const [addingOption, setAddingOption] = useState(false);
  // Bumped each time the add-packaging dialog opens, so a slow insert only closes/clears the
  // dialog instance it was started from and never a reopened one.
  const addOptionDialogInstance = useRef(0);

  const patchDraft = (patch: Partial<FastCreateDraftSnapshot>) =>
    setDraft((prev) => ({ ...prev, ...patch }));

  const packagingRequestRef = useRef(0);
  const packagingMounted = useRef(false);
  const loadPackagingOptions = useCallback(async () => {
    if (!packagingMounted.current) return;
    const requestId = ++packagingRequestRef.current;
    const { rules, error } = await fetchActiveSkuCodeRules();
    // Cleanup advances the request generation, so an unmounted or remounted instance is stale.
    if (requestId !== packagingRequestRef.current) return;
    setPackagingRules(rules.filter((r) => r.code_type === "packaging"));
    setPackagingRulesError(error);
  }, []);

  useEffect(() => {
    packagingMounted.current = true;
    void loadPackagingOptions();
    return () => {
      packagingMounted.current = false;
      packagingRequestRef.current += 1;
    };
  }, [loadPackagingOptions]);

  // Unmounting abandons any in-flight save's claim on the draft.
  useEffect(() => () => saveOwnership.invalidate(), [saveOwnership]);

  // Restore a preserved Fast Create draft (e.g. after an accidental navigation) once on mount.
  useEffect(() => {
    const stored = loadFastCreateDraft();
    if (!stored) return;
    saveOwnership.invalidate();
    setDraft(stored);
    setRestoredFromDraft(true);
  }, [saveOwnership]);

  const hasUnsavedWork = !!draft.productName.trim() || !!draft.suggestions;

  // Keep the session draft in sync while the user works, so accidental navigation never loses it.
  useEffect(() => {
    if (!hasUnsavedWork) return;
    saveFastCreateDraft(draft);
  }, [draft, hasUnsavedWork]);

  const requirements = useMemo(
    () => getSaleTypeRequirements(draft.saleType, { b2bEnabled: draft.b2bEnabled }),
    [draft.saleType, draft.b2bEnabled],
  );

  const readinessCategories = useMemo(() => fastCreateReadinessCategories(draft), [draft]);
  const readinessScore = useMemo(
    () => fastCreateReadinessScore(readinessCategories),
    [readinessCategories],
  );
  const meterStatus = getBuildMeterStatus(readinessScore);

  const categoryLabel = useMemo(
    () =>
      FAST_CREATE_PRODUCT_LINES.find((c) => c.key === draft.categoryKey)?.label ??
      draft.categoryKey,
    [draft.categoryKey],
  );

  const shortSku = useMemo(
    () => (draft.resolvedSku ? deriveShortSku(draft.resolvedSku) : null),
    [draft.resolvedSku],
  );

  const packagingBlocked = requirements.requiresPackaging && !draft.packagingCode;

  const requestNavigation = (path: string) => {
    if (hasUnsavedWork) {
      setPendingNavPath(path);
      return;
    }
    nav(path);
  };

  /** True while the draft still has the category and packaging a SKU request started with. */
  const skuInputsUnchanged = (started: {
    categoryKey: FastCreateDraftSnapshot["categoryKey"];
    packagingCode: string | null;
  }) =>
    draftRef.current.categoryKey === started.categoryKey &&
    draftRef.current.packagingCode === started.packagingCode;

  /**
   * The active draft is being discarded or replaced: drop every in-flight save, generate,
   * SKU refresh and upload so none can write into the new draft, and release their busy flags.
   */
  const abandonInFlightWork = () => {
    saveOwnership.invalidate();
    setSaving(false);
    setGenerating(false);
  };

  const discardDraft = () => {
    abandonInFlightWork();
    clearFastCreateDraft();
    setDraft(emptyFastCreateDraft());
    setSkuError(null);
    setDiscardConfirmOpen(false);
    toast.success("Draft cleared.");
  };

  const resolveSkuPreview = async (session = saveOwnership.session()) => {
    // Read the latest inputs, not a render closure: when this runs as part of Generate the
    // closure can be several renders old.
    const started = {
      categoryKey: draftRef.current.categoryKey,
      packagingCode: draftRef.current.packagingCode,
      resolvedSku: draftRef.current.resolvedSku,
    };
    // A result is only valid for the draft session AND the category/packaging it was asked for.
    const stillCurrent = () =>
      saveOwnership.isCurrentSession(session) && skuInputsUnchanged(started);
    if (!started.categoryKey) return null;
    setSkuError(null);
    const needsPackaging = getSaleTypeRequirements(draftRef.current.saleType, {
      b2bEnabled: draftRef.current.b2bEnabled,
    }).requiresPackaging;
    if (needsPackaging && !started.packagingCode) {
      setSkuError("SKU blocked — select a valid packaging type first.");
      patchDraft({ resolvedSku: null });
      return null;
    }
    try {
      const result = await requireFastCreateSku(
        started.categoryKey,
        started.resolvedSku,
        started.packagingCode,
      );
      // Discarded, replaced, or the category/packaging changed while the SKU resolved: a SKU
      // for the old inputs must not land on the draft (it would be reused on save).
      if (!stillCurrent()) return null;
      patchDraft({ resolvedSku: result.sku });
      return result.sku;
    } catch (e) {
      // An outdated failure must not clear a valid SKU or show an error for old inputs.
      if (!stillCurrent()) return null;
      const msg = e instanceof Error ? e.message : FAST_CREATE_SKU_BLOCK_MESSAGE;
      setSkuError(msg);
      patchDraft({ resolvedSku: null });
      return null;
    }
  };

  const generate = async () => {
    if (!draft.productName.trim()) {
      toast.error("Enter a product name first.");
      return;
    }
    const session = saveOwnership.session();
    const started = { name: draft.productName.trim(), categoryKey: draft.categoryKey };
    if (!started.categoryKey) return;
    // Suggestions are built from the product name and category: only apply them while both
    // are unchanged and the draft is the one Generate was started for.
    const inputsUnchanged = () =>
      saveOwnership.isCurrentSession(session) &&
      draftRef.current.productName.trim() === started.name &&
      draftRef.current.categoryKey === started.categoryKey;
    setGenerating(true);
    try {
      const base = buildHeuristicSuggestions(started.name, started.categoryKey);
      const enriched = await enrichSuggestionsWithAi(
        base,
        started.name,
        String(base.formPatch.category ?? categoryLabel),
      );
      if (!saveOwnership.isCurrentSession(session)) return;
      if (!inputsUnchanged()) {
        toast.info(
          "The product name or category changed while suggestions were generating, so they were discarded. Generate again.",
        );
        return;
      }
      patchDraft({
        suggestions: enriched,
        editedDescription: null,
        editedAliases: null,
        editedWhatsappKeywords: null,
      });
      await resolveSkuPreview(session);
      if (!inputsUnchanged()) return;
      toast.success("Suggestions ready — review, edit, and create.");
    } catch (e) {
      if (!inputsUnchanged()) return;
      toast.error(e instanceof Error ? e.message : "Could not generate suggestions");
    } finally {
      if (saveOwnership.isCurrentSession(session)) setGenerating(false);
    }
  };

  /** Applies operator edits over the generated suggestions before save/handoff. */
  const effectiveSuggestions = (): FastCreateSuggestions | null => {
    if (!draft.suggestions) return null;
    const next: FastCreateSuggestions = {
      ...draft.suggestions,
      formPatch: { ...draft.suggestions.formPatch },
    };
    if (draft.editedDescription?.trim()) {
      next.formPatch.description = draft.editedDescription.trim();
    }
    if (draft.editedAliases != null) {
      const parsed = sanitizeAiFragments(draft.editedAliases.split(/[,\n]/));
      next.aliases = parsed.map((alias) => ({ alias, alias_type: "search_term" }));
    }
    if (draft.editedWhatsappKeywords != null) {
      next.whatsappKeywords = sanitizeAiFragments(draft.editedWhatsappKeywords.split(/[,\n]/));
    }
    return next;
  };

  const missingRequired = fastCreateMissingDraftFields(readinessCategories);
  const readyToCreate = missingRequired.length === 0 && !skuError && !packagingBlocked;

  const [handoff, setHandoff] = useState<null | {
    message: string;
    tone: "success" | "warning";
    kind: "draft" | "product";
    productId: string | null;
    mediaPath: string | null;
    sku: string | null;
  }>(null);

  const create = async () => {
    if (!readyToCreate || !draft.categoryKey) {
      toast.error(`Cannot create yet. Missing: ${missingRequired.join(", ")}`);
      return;
    }
    const token = saveOwnership.begin();
    const skuStarted = { categoryKey: draft.categoryKey, packagingCode: draft.packagingCode };
    setSaving(true);
    try {
      const skuResult = await requireFastCreateSku(
        draft.categoryKey,
        draft.resolvedSku,
        draft.packagingCode,
      );
      // The draft was discarded or replaced while the SKU was resolving: do not write the
      // SKU into the new draft and do not create a product for a draft that no longer exists.
      if (!saveOwnership.owns(token)) return;
      // The save itself proceeds with the values it started with; only skip writing that SKU
      // back if the operator changed category/packaging meanwhile (it would not match).
      if (skuInputsUnchanged(skuStarted)) patchDraft({ resolvedSku: skuResult.sku });

      const payload =
        effectiveSuggestions() ??
        buildHeuristicSuggestions(draft.productName.trim(), draft.categoryKey);
      const result = await saveFastCreateProduct({
        suggestions: payload,
        heroUrl: null,
        roles,
        categoryKey: draft.categoryKey,
        resolvedSku: skuResult.sku,
        extraFormPatch: fastCreateFormPatchFromDraft(draft),
        saleType: draft.saleType,
        productBuilder: builderForm,
      });

      const receipt = resolveFastCreateSubmitReceipt(result, requirements.requiresHeroImage);
      completeOwnedSave(
        saveOwnership,
        token,
        {
          clearDraft: clearFastCreateDraft,
          notify: () => {
            if (receipt.tone === "warning") {
              toast.warning(receipt.message, { duration: 12000 });
            } else {
              toast.success(receipt.message);
            }
          },
          navigate: () => {
            if (!receipt.navigateTo) return;
            // Show where the work went and offer clear next steps instead of jumping away.
            const isMedia = receipt.navigateTo.startsWith("/products/new/fast/media");
            const productMatch = /^\/products\/([^/?]+)$/.exec(receipt.navigateTo);
            setHandoff({
              message: receipt.message,
              tone: receipt.tone,
              kind: productMatch ? "product" : "draft",
              productId: productMatch ? productMatch[1] : null,
              mediaPath: isMedia ? receipt.navigateTo : null,
              sku: skuResult.sku,
            });
          },
          // The save finished after the draft was discarded or replaced. The product may
          // already exist, so say so without touching the current draft or navigating.
          notifyDetached: () => {
            toast.info(receipt.detachedMessage, { duration: 12000 });
          },
        },
        { clearDraft: receipt.clearDraft, hasNavigateTarget: !!receipt.navigateTo },
      );
    } catch (e) {
      // A stale request's failure is irrelevant to the draft the operator is now working on.
      if (saveOwnership.owns(token)) {
        toast.error(e instanceof Error ? e.message : "Create failed");
      }
    } finally {
      // Only the owning request resets the button; discard already did for stale ones.
      if (saveOwnership.owns(token)) setSaving(false);
    }
  };

  const openAddOptionDialog = () => {
    addOptionDialogInstance.current += 1;
    setAddOptionOpen(true);
  };

  const addPackagingOption = async () => {
    const code = newOptionCode
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, "");
    const label = newOptionLabel.trim();
    if (!code || !label) {
      toast.error("Both code and label are required.");
      return;
    }
    const session = saveOwnership.session();
    const dialogInstance = addOptionDialogInstance.current;
    setAddingOption(true);
    try {
      const { error } = await supabase.from("sku_code_rules").insert({
        code_type: "packaging",
        code,
        label,
        is_active: true,
      });
      if (error) throw new Error(error.message);
      toast.success(`Packaging option "${label}" added.`);
      // Close and clear only the dialog this insert was started from; if it was closed and
      // reopened meanwhile, that newer dialog (and what the operator typed) is left alone.
      if (addOptionDialogInstance.current === dialogInstance) {
        setAddOptionOpen(false);
        setNewOptionCode("");
        setNewOptionLabel("");
      }
      await loadPackagingOptions();
      // The option now exists for everyone, but only select it on the draft it was added for.
      if (!saveOwnership.isCurrentSession(session)) return;
      setSkuError(null);
      patchDraft({ packagingCode: code, packagingLabel: label, resolvedSku: null });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not add option");
    } finally {
      setAddingOption(false);
    }
  };

  // Keyboard and screen-reader users follow the form to the step they moved to.
  const focusedStep = useRef(guidedStep);
  useEffect(() => {
    if (focusedStep.current === guidedStep) return;
    focusedStep.current = guidedStep;
    document.querySelector<HTMLElement>(`[data-step-heading="${guidedStep}"]`)?.focus();
  }, [guidedStep]);

  const suggestions = draft.suggestions;
  const aliasesText =
    draft.editedAliases ?? (suggestions ? suggestions.aliases.map((a) => a.alias).join(", ") : "");
  const keywordsText =
    draft.editedWhatsappKeywords ?? (suggestions ? suggestions.whatsappKeywords.join(", ") : "");
  const descriptionText =
    draft.editedDescription ?? String(suggestions?.formPatch.description ?? "");

  const activeCategorySuggestion =
    categorySuggestion ?? suggestCategoryFromDraft(draft)?.suggestedKey ?? null;

  const tryAdvanceGuided = async () => {
    const gate = canLeaveGuidedStep(guidedStep, draft, { readyToCreate, missingRequired });
    if (!gate.ok) {
      setStepError({ draft, message: gate.reason ?? "Complete this step before continuing." });
      return;
    }
    setStepError(null);
    if (guidedStep === "capture") {
      if (!draft.categoryKey && activeCategorySuggestion) {
        setCategorySuggestion(activeCategorySuggestion);
      }
    }
    if (guidedStep === "capture" || guidedStep === "suggestions") {
      if (draft.productName.trim() && draft.categoryKey && !draft.suggestions) {
        await generate();
      }
    }
    const next = nextGuidedStep(guidedStep);
    if (next) setGuidedStep(next);
  };

  const tryBackGuided = () => {
    setStepError(null);
    const prev = previousGuidedStep(guidedStep);
    if (prev) setGuidedStep(prev);
  };

  const acceptCategorySuggestion = () => {
    if (!activeCategorySuggestion) return;
    patchDraft({
      categoryKey: activeCategorySuggestion,
      suggestions: null,
      resolvedSku: null,
    });
    setCategorySuggestionAccepted(true);
    setCategorySuggestionEditing(false);
  };

  const showGuided = (step: GuidedFastCreateStepId) => guidedStep === step;

  return (
    <>
      <CatalogueWriteModeBanner />
      {handoff && (
        <section
          aria-label="Submission confirmation"
          className="mb-4 rounded-lg border border-success/40 bg-success/10 p-4 space-y-3"
        >
          <div>
            <h2 className="font-display text-lg">
              {handoff.kind === "draft" ? "Draft saved to Approval Queue" : "Product draft created"}
            </h2>
            <p className="text-sm text-muted-foreground">
              {handoff.message}
              {handoff.sku ? ` Product code: ${handoff.sku}.` : ""}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {handoff.productId ? (
              <Button asChild size="sm">
                <Link to={`/products/${handoff.productId}`}>Open in Full Editor</Link>
              </Button>
            ) : null}
            <Button asChild size="sm" variant={handoff.productId ? "outline" : "default"}>
              <Link to="/admin/catalogue-product-studio">Open in Product Studio</Link>
            </Button>
            <Button asChild size="sm" variant="outline">
              <Link to="/approvals">View Approval Queue</Link>
            </Button>
            {handoff.mediaPath ? (
              <Button asChild size="sm" variant="outline">
                <Link to={handoff.mediaPath}>Add product photo</Link>
              </Button>
            ) : null}
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => {
                setHandoff(null);
              }}
            >
              Create another
            </Button>
          </div>
        </section>
      )}
      {restoredFromDraft && (
        <div className="mb-4 rounded-md border border-accent/40 bg-accent/10 px-4 py-2 text-xs text-foreground">
          Restored your unsaved draft from this session.
        </div>
      )}
      <PageHeader
        title="Add product (guided)"
        subtitle="Photo and name → review AI suggestions → create a draft for human approval. Nothing publishes automatically."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" asChild>
              <Link to="/products/quality-queue">Quality queue</Link>
            </Button>
            {hasUnsavedWork && (
              <Button variant="ghost" onClick={() => setDiscardConfirmOpen(true)}>
                <Trash2 className="h-4 w-4 mr-1" /> Clear
              </Button>
            )}
            <Button
              variant="outline"
              onClick={() => {
                requestNavigation("/products/new/fast/media");
              }}
            >
              Resume photo submission
            </Button>
            <Button variant="outline" onClick={() => requestNavigation("/products/new")}>
              Full editor
            </Button>
            <Button variant="outline" onClick={() => requestNavigation("/admin/import/category-1")}>
              Menu upload
            </Button>
          </div>
        }
      />

      <GuidedFastCreateStepper current={guidedStep} />

      <div className="mb-4">
        <BuildMeterBar score={readinessScore} categories={readinessCategories} />
        <p className="mt-1 text-xs text-muted-foreground">
          {meterStatus.meetsThreshold
            ? "Ready for catalogue draft review after create."
            : "Draft only — complete the missing fields for catalogue draft review."}
        </p>
      </div>

      <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-2 lg:gap-6">
        <div className="card-elevated min-w-0 p-4 sm:p-6 space-y-5">
          <div className={cn(!showGuided("capture") && "hidden")}>
            <div className="flex items-center gap-2 text-accent-text">
              <Zap className="h-5 w-5" />
              <h2 data-step-heading="capture" tabIndex={-1} className="font-display text-xl">
                Step 1 — Photo &amp; name
              </h2>
            </div>
            <p className="text-xs text-muted-foreground">
              Use the intake tabs to scan a label or upload a photo for OCR. Enter the product name
              staff will search for. Photos for publication are submitted after a person approves
              the draft.
            </p>
            <FastCreateIntakePanel
              draft={draft}
              onApply={(next) => {
                abandonInFlightWork();
                setDraft(next);
                setRestoredFromDraft(false);
                if (next.categoryKey) {
                  setCategorySuggestionAccepted(true);
                  setCategorySuggestionEditing(false);
                }
              }}
            />
            <div className="space-y-2">
              <Label>Product name</Label>
              <Input
                aria-label="Product name"
                value={draft.productName}
                onChange={(e) => patchDraft({ productName: e.target.value, suggestions: null })}
                placeholder="Misr 15 / Cashew Pyramid Gift Box"
                autoFocus
              />
            </div>
          </div>

          <div className={cn(!showGuided("suggestions") && "hidden")}>
            <h2 data-step-heading="suggestions" tabIndex={-1} className="font-display text-xl">
              Step 2 — Review suggestions
            </h2>
            <SuggestionField
              label="Product line (category)"
              suggested={!!activeCategorySuggestion && !draft.categoryKey}
              accepted={categorySuggestionAccepted || !!draft.categoryKey}
              editing
              onAccept={
                activeCategorySuggestion && !draft.categoryKey
                  ? acceptCategorySuggestion
                  : undefined
              }
              onStartEdit={() => {
                setCategorySuggestionEditing((v) => !v);
              }}
              displayValue={
                draft.categoryKey
                  ? FAST_CREATE_PRODUCT_LINES.find((c) => c.key === draft.categoryKey)?.label
                  : activeCategorySuggestion
                    ? FAST_CREATE_PRODUCT_LINES.find((c) => c.key === activeCategorySuggestion)
                        ?.label
                    : null
              }
              hint="Suggested from the product name — accept only if it matches what you sell."
            >
              <select
                aria-label="Product line (category)"
                className="w-full h-10 px-3 rounded-md border bg-background text-sm"
                id="fast-create-category"
                required
                value={draft.categoryKey || activeCategorySuggestion || ""}
                onChange={(e) =>
                  patchDraft({
                    categoryKey: e.target.value as FastCreateCategoryKey,
                    suggestions: null,
                    resolvedSku: null,
                  })
                }
              >
                <option value="" disabled>
                  Select a product line
                </option>
                {FAST_CREATE_PRODUCT_LINES.map((c) => (
                  <option key={c.key} value={c.key}>
                    {c.label}
                  </option>
                ))}
              </select>
            </SuggestionField>
            <AutoFilledNote categoryKey={draft.categoryKey} />
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="secondary"
                disabled={generating || !draft.productName.trim() || !draft.categoryKey}
                onClick={() => void generate()}
              >
                {generating ? (
                  <Loader2 className="h-4 w-4 mr-1 animate-spin" />
                ) : (
                  <Sparkles className="h-4 w-4 mr-1" />
                )}
                Generate suggestions
              </Button>
            </div>
          </div>

          <div className={cn(!(showGuided("details") || showGuided("submit")) && "hidden")}>
            <div className="flex items-center gap-2 text-accent-text">
              <Zap className="h-5 w-5" />
              <h2
                data-step-heading={showGuided("details") ? "details" : "submit"}
                tabIndex={-1}
                className="font-display text-xl"
              >
                {showGuided("details")
                  ? "Step 3 — Sale details"
                  : "Step 4 — Approve & create draft"}
              </h2>
            </div>

            <div className={cn(!showGuided("details") && "hidden", "space-y-2")}>
              <Label>Sale type / product use</Label>
              <select
                aria-label="Sale type or product use"
                className="w-full h-10 px-3 rounded-md border bg-background text-sm"
                value={draft.saleType}
                onChange={(e) =>
                  patchDraft({ saleType: e.target.value as SaleType, resolvedSku: null })
                }
              >
                {[
                  ...FAST_CREATE_SALE_TYPES,
                  // A restored older draft may carry a type Fast Create no longer offers.
                  ...SALE_TYPES.filter(
                    (t) =>
                      t.key === draft.saleType &&
                      !FAST_CREATE_SALE_TYPES.some((f) => f.key === t.key),
                  ),
                ].map((t) => (
                  <option key={t.key} value={t.key}>
                    {t.label}
                  </option>
                ))}
              </select>
              <p className="text-xs text-muted-foreground">
                Creating Export, BOM, or Packaging Material?{" "}
                <Link to="/products/new" className="underline underline-offset-2">
                  Open Full Editor
                </Link>
              </p>
              {draft.saleType === "retail_ready_pack" && (
                <label className="flex items-center gap-2 text-xs text-muted-foreground">
                  <input
                    type="checkbox"
                    checked={draft.b2bEnabled}
                    onChange={(e) => patchDraft({ b2bEnabled: e.target.checked })}
                  />
                  Also sold B2B (requires B2B price)
                </label>
              )}
            </div>

            {showGuided("details") ? (
              <details className="rounded-md border p-3" data-testid="fast-create-product-builder">
                <summary className="cursor-pointer text-sm font-medium">
                  Product Builder details (optional)
                </summary>
                <div className="pt-3">
                  <ProductBuilderPanel
                    archetype={builderArchetype}
                    value={builderForm}
                    onChange={setBuilderForm}
                    disabled={saving}
                  />
                </div>
              </details>
            ) : null}

            {showGuided("details") && requirements.requiresPackaging && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label>Packaging type</Label>
                  <Button type="button" size="sm" variant="ghost" onClick={openAddOptionDialog}>
                    <Plus className="h-3.5 w-3.5 mr-1" /> Add option
                  </Button>
                </div>
                <select
                  aria-label="Packaging type"
                  className="w-full h-10 px-3 rounded-md border bg-background text-sm"
                  value={
                    draft.packagingCode ?? (packagingRules.length ? "" : PACKAGING_MISSING_SENTINEL)
                  }
                  onChange={(e) => {
                    const code = e.target.value;
                    // The old "select packaging" error must not keep Create disabled.
                    setSkuError(null);
                    if (code === PACKAGING_MISSING_SENTINEL || !code) {
                      patchDraft({
                        packagingCode: null,
                        packagingLabel: null,
                        resolvedSku: null,
                      });
                      return;
                    }
                    const rule = packagingRules.find((r) => r.code === code);
                    patchDraft({
                      packagingCode: code,
                      packagingLabel: rule?.label ?? code,
                      resolvedSku: null,
                    });
                  }}
                >
                  <option value="">Select packaging…</option>
                  {packagingRules.map((r) => (
                    <option key={r.code} value={r.code}>
                      {r.label}
                    </option>
                  ))}
                  <option value={PACKAGING_MISSING_SENTINEL}>
                    My packaging is not listed — add it with “Add option”
                  </option>
                </select>
                {packagingRulesError && (
                  <p className="text-xs text-warning dark:text-warning">
                    Packaging options loaded with a warning: {packagingRulesError}
                  </p>
                )}
                {packagingBlocked && (
                  <p className="text-xs text-warning dark:text-warning">
                    No packaging selected — SKU generation and create are blocked until packaging is
                    chosen or a missing option is added to the taxonomy.
                  </p>
                )}
              </div>
            )}

            {showGuided("details") && requirements.requiresQtyPerPack && (
              <div className="space-y-2">
                <Label>Pack content</Label>
                <div className="flex gap-2">
                  <Input
                    type="number"
                    min="0"
                    step={draft.packContentUnit === "pcs" ? "1" : "any"}
                    inputMode={draft.packContentUnit === "pcs" ? "numeric" : "decimal"}
                    aria-label={
                      draft.packContentUnit === "pcs"
                        ? "Quantity per pack in pieces"
                        : `Pack content in ${draft.packContentUnit === "g" ? "grams" : "kilograms"}`
                    }
                    value={draft.qtyPerPack}
                    onChange={(e) => patchDraft({ qtyPerPack: e.target.value })}
                    placeholder={draft.packContentUnit === "pcs" ? "6" : "500"}
                  />
                  <select
                    className="h-10 rounded-md border bg-background px-3 text-sm"
                    aria-label="Pack content unit"
                    value={draft.packContentUnit}
                    onChange={(e) => {
                      patchDraft({ packContentUnit: e.target.value as PackContentUnit });
                    }}
                  >
                    {isWeightBasedFastCreateCategory(draft.categoryKey) &&
                      draft.packContentUnit === "pcs" && (
                        <option value="pcs" disabled>
                          Pieces (choose a weight unit)
                        </option>
                      )}
                    {PACK_CONTENT_UNITS.filter(
                      (u) => !isWeightBasedFastCreateCategory(draft.categoryKey) || u.key !== "pcs",
                    ).map((u) => (
                      <option key={u.key} value={u.key}>
                        {u.label}
                      </option>
                    ))}
                  </select>
                </div>
                <p className="text-xs text-muted-foreground">
                  Pieces for counted packs (6 pcs box); grams or kilograms for weight packs (500 g
                  box, 250 g jar).
                </p>
              </div>
            )}

            {showGuided("details") &&
              (requirements.requiresMrp || requirements.requiresB2bPrice) && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {requirements.requiresMrp && (
                    <div className="space-y-2">
                      <Label>MRP (₹)</Label>
                      <Input
                        type="number"
                        min="0"
                        aria-label="MRP in rupees"
                        value={draft.mrp}
                        onChange={(e) => patchDraft({ mrp: e.target.value })}
                        placeholder="450"
                      />
                    </div>
                  )}
                  {requirements.requiresB2bPrice && (
                    <div className="space-y-2">
                      <Label>B2B price (₹)</Label>
                      <Input
                        type="number"
                        min="0"
                        aria-label="B2B price in rupees"
                        value={draft.b2bPrice}
                        onChange={(e) => patchDraft({ b2bPrice: e.target.value })}
                        placeholder="380"
                      />
                    </div>
                  )}
                </div>
              )}
            {showGuided("details") &&
              (requirements.requiresMrp || requirements.requiresB2bPrice) && (
                <p className="text-xs text-muted-foreground">
                  Prices entered here carry into Full Editor and readiness checks — final channel
                  pricing approval still happens in Sales Pricing Rules.
                </p>
              )}

            {showGuided("submit") && requirements.requiresHeroImage && (
              <div className="space-y-2 rounded-md border border-dashed p-3">
                <h3 className="text-sm font-medium">Product photo — after approval</h3>
                <p className="text-xs text-muted-foreground">
                  First submit the product draft for approval. Once approved, resume photo
                  submission using its assigned product record. The photo stays private until
                  separately reviewed and promoted.
                </p>
              </div>
            )}

            {showGuided("details") && requirements.requiresExportFields && (
              <p className="text-xs text-muted-foreground rounded-md border border-dashed p-2">
                Export details (export price, carton dimensions, CBM, country labels) — complete in
                Full Editor after creating the draft.
              </p>
            )}

            <div className="rounded-md border border-dashed p-3 text-sm space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground">Product code (SKU)</span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => void resolveSkuPreview()}
                  disabled={generating || packagingBlocked || !draft.categoryKey}
                >
                  Refresh code
                </Button>
              </div>
              {draft.resolvedSku ? (
                <>
                  <div className="font-mono font-medium text-foreground">{draft.resolvedSku}</div>
                  <div className="flex items-center justify-between gap-2 pt-1 border-t border-dashed">
                    <span className="text-muted-foreground text-xs">Short SKU (staff/search)</span>
                    <span className="font-mono text-xs font-medium text-foreground">
                      {shortSku}
                    </span>
                  </div>
                  {draft.packagingLabel && (
                    <p className="text-xs text-muted-foreground">
                      Packaging: {draft.packagingLabel}
                    </p>
                  )}
                </>
              ) : skuError ? (
                <p className="text-destructive text-xs">{skuError}</p>
              ) : packagingBlocked ? (
                <p className="text-xs text-warning dark:text-warning">
                  SKU invalid — fix packaging/category before approval.
                </p>
              ) : (
                <p className="text-xs text-muted-foreground">
                  Fill defaults or click Refresh code to get the product code.
                </p>
              )}
            </div>

            <p className="text-xs text-muted-foreground">{CATEGORY_PREFEED_DISCLAIMER}</p>

            <div className={cn(!showGuided("submit") && "hidden")}>
              <p className="text-sm text-muted-foreground">
                Creating a <strong>draft</strong> sends this product to the Approval Queue. A person
                must approve before it is published or receives a live catalogue photo slot.
              </p>
              <div className="flex flex-wrap gap-2 pt-2">
                <Button
                  type="button"
                  disabled={!readyToCreate || saving}
                  onClick={create}
                  title={readyToCreate ? undefined : `Missing: ${missingRequired.join(", ")}`}
                >
                  {saving ? (
                    <Loader2 className="h-4 w-4 mr-1 animate-spin" />
                  ) : (
                    <ArrowRight className="h-4 w-4 mr-1" />
                  )}
                  Create Product Draft
                </Button>
              </div>
              {!readyToCreate && missingRequired.length > 0 && (
                <p className="text-xs text-muted-foreground">
                  Complete to create: {missingRequired.join(", ")}. Your input is kept as a session
                  draft meanwhile.
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap justify-between gap-2 pt-4 border-t">
            {stepError?.draft === draft && (
              <p role="alert" className="w-full text-sm text-destructive">
                {stepError.message}
              </p>
            )}
            <Button
              type="button"
              variant="outline"
              disabled={guidedStep === "capture"}
              onClick={tryBackGuided}
            >
              Back
            </Button>
            {guidedStep !== "submit" ? (
              <Button type="button" onClick={() => void tryAdvanceGuided()}>
                Continue
              </Button>
            ) : null}
          </div>
        </div>

        {(showGuided("suggestions") || showGuided("submit")) && (
          <div className="card-elevated min-w-0 p-4 sm:p-6 space-y-4">
            <h2 className="font-display text-xl">System suggestions (editable)</h2>
            {!suggestions ? (
              <p className="text-sm text-muted-foreground">
                Pick a category to preview defaults, then click{" "}
                <strong>Fill defaults (offline)</strong> for local descriptions, aliases, WhatsApp
                keywords, and category defaults — all editable before create.
              </p>
            ) : (
              <div className="space-y-4 text-sm">
                <div>
                  <div className="text-xs uppercase tracking-wide text-muted-foreground mb-1">
                    Description
                  </div>
                  <Textarea
                    rows={3}
                    className="text-xs"
                    aria-label="Description"
                    value={descriptionText}
                    onChange={(e) => patchDraft({ editedDescription: e.target.value })}
                  />
                </div>

                <div className="grid sm:grid-cols-3 gap-3">
                  <div>
                    <div className="text-xs text-muted-foreground">HSN</div>
                    <div className="font-medium">
                      {String(suggestions.formPatch.hsn_code ?? "—")}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-muted-foreground">GST</div>
                    <div className="font-medium">
                      {String(suggestions.formPatch.gst_rate ?? "—")}%
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-muted-foreground">Shelf life</div>
                    <div className="font-medium">
                      {String(suggestions.formPatch.shelf_life_days ?? "—")} days
                    </div>
                  </div>
                </div>
                <p className="text-xs text-warning dark:text-warning">
                  Suggested default only — requires compliance review.
                </p>

                <div>
                  <div className="text-xs uppercase tracking-wide text-muted-foreground mb-1">
                    Aliases (comma-separated, editable)
                  </div>
                  <Textarea
                    rows={2}
                    className="text-xs"
                    aria-label="Search aliases"
                    value={aliasesText}
                    onChange={(e) => patchDraft({ editedAliases: e.target.value })}
                  />
                </div>

                <div>
                  <div className="text-xs uppercase tracking-wide text-muted-foreground mb-1">
                    WhatsApp keywords (comma-separated, editable)
                  </div>
                  <Textarea
                    rows={2}
                    className="text-xs"
                    aria-label="WhatsApp keywords"
                    value={keywordsText}
                    onChange={(e) => patchDraft({ editedWhatsappKeywords: e.target.value })}
                  />
                </div>

                <div>
                  <div className="text-xs uppercase tracking-wide text-muted-foreground mb-1">
                    Label starter
                  </div>
                  <p className="text-muted-foreground">
                    {draft.qtyPerPack && Number(draft.qtyPerPack) > 0
                      ? `${draft.qtyPerPack} pcs ${String(suggestions.formPatch.primary_uom ?? "box")}${draft.packagingLabel ? ` · ${draft.packagingLabel}` : ""}`
                      : suggestions.labelStarter.net_weight_hint}
                  </p>
                </div>
              </div>
            )}

            {!suggestions && (
              <div className="rounded-md border p-3 text-sm bg-muted/30 space-y-2">
                <div className="font-medium">Category preview: {categoryLabel}</div>
                <div className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-3">
                  {(
                    [
                      "hsn_code",
                      "gst_rate",
                      "shelf_life_days",
                      "primary_uom",
                      "main_department",
                    ] as const
                  ).map((k) => {
                    const d = FAST_CREATE_PRODUCT_LINES.find(
                      (c) => c.key === draft.categoryKey,
                    )?.defaults;
                    return (
                      <div key={k}>
                        <span className="text-muted-foreground">{k}: </span>
                        <span>{String((d as Record<string, unknown>)?.[k] ?? "—")}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      <Dialog open={!!pendingNavPath} onOpenChange={(open) => !open && setPendingNavPath(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Save draft and continue?</DialogTitle>
            <DialogDescription>
              You have unsaved Fast Create input. Save it as a draft for this session before
              leaving? Saved drafts also pre-fill the Full Editor.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="flex-col sm:flex-row gap-2">
            <Button variant="outline" onClick={() => setPendingNavPath(null)}>
              Cancel
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                if (pendingNavPath) {
                  const path = pendingNavPath;
                  clearFastCreateDraft();
                  setPendingNavPath(null);
                  nav(path);
                }
              }}
            >
              Continue without saving
            </Button>
            <Button
              onClick={() => {
                saveFastCreateDraft(draft);
                if (pendingNavPath) {
                  const path = pendingNavPath;
                  setPendingNavPath(null);
                  nav(path);
                }
              }}
            >
              Save & continue
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={discardConfirmOpen} onOpenChange={setDiscardConfirmOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Clear this draft?</DialogTitle>
            <DialogDescription>
              This clears the product name, category, packaging, prices, image, and generated
              suggestions from this session. This cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDiscardConfirmOpen(false)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={discardDraft}>
              Clear draft
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={addOptionOpen} onOpenChange={setAddOptionOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add packaging option</DialogTitle>
            <DialogDescription>
              Adds a new packaging option for everyone to choose. Options already used by products
              are never deleted.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label>Code (A–Z, 0–9)</Label>
              <Input
                aria-label="Packaging code"
                value={newOptionCode}
                onChange={(e) => setNewOptionCode(e.target.value)}
                placeholder="PREMBOX"
              />
            </div>
            <div className="space-y-1">
              <Label>Label</Label>
              <Input
                aria-label="Packaging label"
                value={newOptionLabel}
                onChange={(e) => setNewOptionLabel(e.target.value)}
                placeholder="Branded Premium Box"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAddOptionOpen(false)}>
              Cancel
            </Button>
            <Button onClick={addPackagingOption} disabled={addingOption}>
              {addingOption ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : null}
              Add option
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
};

export default FastCreateProduct;
