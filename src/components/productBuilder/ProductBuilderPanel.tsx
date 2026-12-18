import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { submitCatalogueDraft } from "@/features/catalogueDrafts/draftService";
import type { FormPackMoqBridge } from "@/features/productAuthority/fullEditorPackMoqBridge";
import { builderOrderMoqFromForm } from "@/features/productAuthority/fullEditorPackMoqBridge";
import type { ProductFamilyKey } from "@/features/productAuthority/productFamilies";
import {
  archetypeDefaults,
  archetypeFromFamily,
  cartonCountForPack,
  resolveCascade,
  type SoftLockedKey,
} from "@/features/productBuilder/archetypes";
import {
  type BuilderFields,
  type BuilderGroup,
  buildProductColumnsPayload,
  loadBuilderFields,
  saveBuilderColumns,
} from "@/features/productBuilder/builderPersistence";
import {
  type CartonFitment,
  previewGrossCartonWeightKg,
} from "@/features/productBuilder/cartonFitment";
import type { BuilderDraftInputs } from "@/features/productBuilder/draftPacking";
import { isFieldVisible, type VisibilityContext } from "@/features/productBuilder/fieldVisibility";
import type { BillingMode, BomComponent } from "@/features/productBuilder/hamperGst";
import { useProductBuilderContract } from "@/features/productBuilder/useContract";
import { FitmentSelector } from "./FitmentSelector";
import { HamperBomTable } from "./HamperBomTable";
import { TaxonomySelect } from "./TaxonomySelect";

type Props = {
  productId: string | null;
  familyKey: ProductFamilyKey | "";
  /** True only for roles that may write the product master directly. */
  canWriteMaster: boolean;
  /** When present, pack/MOQ/minimums follow Full Editor Tab 2 form fields. */
  formPackMoqBridge?: FormPackMoqBridge;
  onDraftInputsChange?: (inputs: BuilderDraftInputs) => void;
};

const STORE_LABELS = new Map<string, string>([
  ["ready_goods_store", "Ready Goods Store (RGS)"],
  ["packing_assembly", "Packing & Assembly Store"],
]);
const storeLabel = (v: string): string => STORE_LABELS.get(v) ?? v;
const DIET = ["vegetarian", "vegan", "contains_egg", "non_vegetarian"] as const;
const MODES = ["ambient", "chilled", "frozen"] as const;

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3 rounded-lg border bg-card p-4">
      <h3 className="type-eyebrow text-muted-foreground">{title}</h3>
      {children}
    </section>
  );
}

function Field({ id, label, children }: { id: string; label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="type-meta block">
        {label}
      </label>
      {children}
    </div>
  );
}

/** Reset form state and pending saves when either the product or archetype changes. */
export function ProductBuilderPanel(props: Props) {
  const key = JSON.stringify([props.productId, archetypeFromFamily(props.familyKey)]);
  return <PanelBody key={key} {...props} />;
}

function PanelBody({
  productId,
  familyKey,
  canWriteMaster,
  formPackMoqBridge,
  onDraftInputsChange,
}: Props) {
  const { state: contract, retry } = useProductBuilderContract();
  const archetype = archetypeFromFamily(familyKey);

  const [usageScope, setUsageScope] = useState<"sellable" | "internal_only">("sellable");
  const [overridden, setOverridden] = useState<Set<SoftLockedKey>>(new Set());
  const [overrides, setOverrides] = useState<ReadonlyMap<SoftLockedKey, string | null>>(new Map());
  const [primaryPack, setPrimaryPack] = useState("");
  const [packCode, setPackCode] = useState("");
  const [fitment, setFitment] = useState<CartonFitment | null>(null);
  const [fitmentId, setFitmentId] = useState<string | null>(null);
  const [order, setOrder] = useState({ value: "", uom: "" });
  const [dispatch, setDispatch] = useState({ value: "", uom: "" });
  const [kgPack, setKgPack] = useState("");
  const [grossPack, setGrossPack] = useState("");
  const [packsPerCarton, setPacksPerCarton] = useState("");
  const [grossCarton, setGrossCarton] = useState("");
  const [grossOverridden, setGrossOverridden] = useState(false);
  const [modes, setModes] = useState<string[]>(["ambient"]);
  const [showAlt, setShowAlt] = useState(false);
  const [exportEnabled, setExportEnabled] = useState(false);
  const [gstChip, setGstChip] = useState<number | null>(null);
  const [quotationCost, setQuotationCost] = useState("");
  const [hamperMrp, setHamperMrp] = useState("");
  const [hamperContents, setHamperContents] = useState("");
  const [bom, setBom] = useState<BomComponent[]>([]);
  const [billing, setBilling] = useState<BillingMode>("itemized_by_gst");
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [touched, setTouched] = useState<ReadonlySet<BuilderGroup>>(new Set());
  const [hydrated, setHydrated] = useState(productId === null);
  const [hydrateError, setHydrateError] = useState<string | null>(null);
  const editVersions = useRef(new Map<BuilderGroup, number>());
  const touchedRef = useRef(touched);
  const formPackMoqBridgeRef = useRef(formPackMoqBridge);
  touchedRef.current = touched;
  formPackMoqBridgeRef.current = formPackMoqBridge;
  const touch = (g: BuilderGroup) => {
    editVersions.current.set(g, (editVersions.current.get(g) ?? 0) + 1);
    setTouched((t) => new Set(t).add(g));
  };

  const cascade = useMemo(
    () => (archetype ? resolveCascade({ archetype, overridden, overrides }) : null),
    [archetype, overridden, overrides],
  );

  const fields: BuilderFields = {
    usageScope,
    orderMoqValue: order.value,
    orderMoqUom: order.uom,
    dispatchMinQty: dispatch.value,
    dispatchMinUom: dispatch.uom,
    kgPerPrimaryPack: kgPack,
    grossWeightPerPackKg: grossPack,
    grossCartonWeightKg: grossCarton,
    grossCartonOverridden: grossOverridden,
    storageModes: modes,
    dietaryType: cascade?.values.dietary_type ?? null,
    cartonFitmentId: fitmentId,
    hamperBillingMode: billing,
  };
  const latestFields = useRef(fields);
  const active = useRef(false);
  useLayoutEffect(() => {
    latestFields.current = fields;
  });
  useLayoutEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);

  // Start from the stored row so an untouched field is never overwritten with a default.
  useEffect(() => {
    if (contract !== "available" || productId === null) return;
    let live = true;
    void loadBuilderFields(productId).then((r) => {
      if (!live) return;
      if (!r.ok) {
        setHydrateError(r.message);
        return;
      }
      const f = r.data;
      const bridge = formPackMoqBridgeRef.current;
      setUsageScope(f.usageScope);
      if (!touchedRef.current.has("order_moq")) {
        const orderFromForm = bridge
          ? builderOrderMoqFromForm(
              {
                moq_value: bridge.moqValue,
                moq_uom: bridge.moqUom,
                primary_pack_type: bridge.primaryPackType,
                primary_pack_uom: bridge.primaryPackUom,
                primary_uom: bridge.primaryUom,
              },
              { value: f.orderMoqValue, uom: f.orderMoqUom },
            )
          : { value: f.orderMoqValue, uom: f.orderMoqUom };
        setOrder(orderFromForm);
      }
      if (!touchedRef.current.has("dispatch_min")) {
        setDispatch({
          value: bridge?.dispatchMinValue ?? f.dispatchMinQty,
          uom: bridge?.dispatchMinUom ?? f.dispatchMinUom,
        });
      }
      setKgPack(f.kgPerPrimaryPack);
      setGrossPack(f.grossWeightPerPackKg);
      setGrossCarton(f.grossCartonWeightKg);
      setGrossOverridden(f.grossCartonOverridden);
      setModes(f.storageModes);
      setFitmentId(f.cartonFitmentId);
      setBilling(f.hamperBillingMode);
      if (f.dietaryType !== null) {
        setOverridden((o) => new Set(o).add("dietary_type"));
        setOverrides((o) => new Map(o).set("dietary_type", f.dietaryType));
      }
      setHydrateError(null);
      setHydrated(true);
    });
    return () => {
      live = false;
    };
  }, [contract, productId]);

  const syncFromForm = !!formPackMoqBridge?.syncFromForm;
  const lockOrderMoq = !!formPackMoqBridge?.lockBuilderOrderMoq;
  const lockDispatch = !!formPackMoqBridge?.lockBuilderDispatch;

  useLayoutEffect(() => {
    if (!formPackMoqBridge?.syncFromForm) return;
    if (formPackMoqBridge.lockBuilderOrderMoq) {
      setOrder({ value: formPackMoqBridge.moqValue, uom: formPackMoqBridge.moqUom });
    }
    if (formPackMoqBridge.lockBuilderDispatch) {
      setDispatch({
        value: formPackMoqBridge.dispatchMinValue,
        uom: formPackMoqBridge.dispatchMinUom,
      });
    }
    setPacksPerCarton(formPackMoqBridge.packsPerMasterCarton);
  }, [formPackMoqBridge]);

  const defaultCartonCount = archetype ? cartonCountForPack(archetype, primaryPack) : null;
  const draftCartonCount = syncFromForm
    ? formPackMoqBridge?.packsPerMasterCarton.trim() || (defaultCartonCount?.toString() ?? "")
    : packsPerCarton.trim() || (defaultCartonCount?.toString() ?? "");
  const draftStorageModes = productId === null || touched.has("storage_modes") ? modes : undefined;
  useLayoutEffect(() => {
    if (contract !== "available" || !archetype) return;
    onDraftInputsChange?.({ cartonCount: draftCartonCount, storageModes: draftStorageModes });
  }, [archetype, contract, draftCartonCount, draftStorageModes, onDraftInputsChange]);

  if (contract === "checking") return null;
  if (contract === "error") {
    return (
      <section
        role="alert"
        className="type-meta status-error flex items-center gap-3 rounded-lg border p-4"
      >
        <span>
          The Product Builder contract could not be checked. This is not the same as it being
          missing.
        </span>
        <Button type="button" variant="outline" size="sm" onClick={retry}>
          Retry
        </Button>
      </section>
    );
  }
  if (contract === "unavailable") {
    return (
      <section
        data-testid="builder-contract-unavailable"
        role="status"
        className="rounded-lg border p-4 type-meta status-warning"
      >
        <p className="type-eyebrow">Product Builder · unavailable</p>
        <p className="mt-1">
          The new builder controls open once Core applies the Product Builder contract (Core PR
          #726) on this backend. Existing editor fields are unaffected.
        </p>
      </section>
    );
  }
  if (!archetype || !cascade) {
    return (
      <section className="rounded-lg border p-4 type-meta">
        <p className="type-eyebrow text-muted-foreground">Product Builder</p>
        <p className="mt-1">Choose a product family to see the fields that apply.</p>
      </section>
    );
  }

  const d = archetypeDefaults(archetype);
  const vis: VisibilityContext = {
    archetype,
    storageModes: modes,
    showAltStorage: showAlt,
    exportEnabled,
  };
  const show = (k: Parameters<typeof isFieldVisible>[1]) => isFieldVisible(vis, k);

  const unlock = (k: SoftLockedKey, initial: string | null) => {
    setOverridden((s) => new Set(s).add(k));
    setOverrides((o) => new Map(o).set(k, initial));
    if (k === "dietary_type") touch("dietary_type");
  };
  const lockedField = (
    k: SoftLockedKey,
    label: string,
    shown: string,
    options: readonly string[],
  ) => {
    const currentValue =
      k === "main_department"
        ? cascade.values.main_department
        : k === "gst_rate"
          ? cascade.values.gst_rate
          : cascade.values.dietary_type;
    return (
      <Field id={`pb-${k}`} label={label}>
        {cascade.locked.has(k) ? (
          <div className="flex items-center gap-2">
            <span
              id={`pb-${k}`}
              className="rounded-md border bg-muted px-3 py-2 type-control tabular-nums"
            >
              {shown || "—"}
            </span>
            <span className="type-caption status-warning rounded px-2 py-0.5">Default</span>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                unlock(k, currentValue);
              }}
            >
              Override
            </Button>
          </div>
        ) : (
          <select
            id={`pb-${k}`}
            className="h-10 w-full rounded-md border bg-background px-3 text-sm"
            value={overrides.get(k) ?? ""}
            onChange={(e) => {
              setOverrides((o) => new Map(o).set(k, e.target.value || null));
              if (k === "dietary_type") touch("dietary_type");
            }}
          >
            <option value="">Choose…</option>
            {options.map((o) => (
              <option key={o} value={o}>
                {storeLabel(o)}
              </option>
            ))}
          </select>
        )}
      </Field>
    );
  };

  const cartonsForPack = cartonCountForPack(archetype, primaryPack);
  const num = (raw: string): number | null => {
    const t = raw.trim();
    if (!t) return null;
    const v = Number(t);
    return Number.isFinite(v) ? v : null;
  };
  const grossPreview = previewGrossCartonWeightKg({
    packsPerMasterCarton: packsPerCarton.trim() ? num(packsPerCarton) : (cartonsForPack ?? null),
    grossWeightPerPackKg: num(grossPack),
    emptyCartonWeightKg: fitment?.empty_carton_weight_kg ?? 0,
    overrideKg: grossOverridden ? num(grossCarton) : null,
  });

  const toggleMode = (m: string) => {
    touch("storage_modes");
    setModes((cur) => {
      if (m === "ambient" && !d.multi_storage_modes) return cur;
      const next = cur.includes(m) ? cur.filter((x) => x !== m) : [...cur, m];
      return next.length ? next : cur;
    });
  };

  const save = async () => {
    if (touched.size === 0) {
      toast.info("No builder changes to save.");
      return;
    }
    const built = buildProductColumnsPayload(fields, touched);
    if (!built.ok) {
      setErrors(built.errors);
      return;
    }
    // Reconcile whole persisted groups (e.g. MOQ quantity + unit) against the submitted
    // snapshot. New groups and changes to submitted groups remain dirty.
    const submittedVersions = new Map(editVersions.current);
    const reconcile = () => {
      const unchanged = [...touched].filter((group) => {
        // A queued edit may not have rendered yet. Keep its group dirty as well.
        if (submittedVersions.get(group) !== editVersions.current.get(group)) return false;
        const groups = new Set([group]);
        const submitted = buildProductColumnsPayload(fields, groups);
        const current = buildProductColumnsPayload(latestFields.current, groups);
        return (
          submitted.ok &&
          current.ok &&
          JSON.stringify(submitted.payload) === JSON.stringify(current.payload)
        );
      });
      setTouched(
        (previous) => new Set([...previous].filter((group) => !unchanged.includes(group))),
      );
    };
    setErrors([]);
    if (!productId) {
      toast.info("Save the product first; builder fields attach to the saved product.");
      return;
    }
    if (!canWriteMaster) {
      // Core #727 maps product_builder fields, but does not clear values or map
      // kg_per_primary_pack through that section. Keep unsupported edits gated.
      if (
        Object.hasOwn(built.payload, "kg_per_primary_pack") ||
        Object.values(built.payload).some((value) => value === null)
      ) {
        setErrors([
          "These changes require a master-write role. Draft approval cannot clear fields or update net pack weight through Product Builder.",
        ]);
        return;
      }
      const draftFields = { ...built.payload };
      if ("gross_carton_weight_overridden" in draftFields) {
        if (!draftFields.gross_carton_weight_overridden) {
          setErrors(["Removing a carton-weight override requires a master-write role."]);
          return;
        }
        delete draftFields.gross_carton_weight_overridden;
      }
      setSaving(true);
      try {
        const result = await submitCatalogueDraft({
          draftType: "product",
          operation: "update",
          targetRecordId: productId,
          payload: { product_builder: draftFields },
        });
        if (!active.current) return;
        if (!result.ok) {
          setErrors([result.message]);
          return;
        }
        reconcile();
        toast.success("Product Builder changes submitted for approval.");
      } catch {
        if (active.current) setErrors(["Could not submit the draft. Please retry."]);
      } finally {
        if (active.current) setSaving(false);
      }
      return;
    }
    setSaving(true);
    const r = await saveBuilderColumns(productId, built.payload);
    if (!active.current) return;
    setSaving(false);
    if (!r.ok) setErrors([r.message]);
    else {
      reconcile();
      if (touched.has("order_moq")) {
        formPackMoqBridge?.onChange({
          moqValue: latestFields.current.orderMoqValue,
          moqUom: latestFields.current.orderMoqUom,
        });
      }
      toast.success(`Saved: ${[...touched].join(", ").replace(/_/g, " ")}.`);
    }
  };

  return (
    <div data-testid="product-builder-panel" data-archetype={archetype} className="space-y-4">
      <p className="type-eyebrow text-muted-foreground">
        Product Builder · {archetype.replace(/_/g, " ")}
      </p>

      {(syncFromForm || productId === null) && (
        <Alert data-testid="builder-pack-moq-form-bridge-hint">
          <AlertDescription className="text-xs">
            {productId === null
              ? "Save the product first. Until then, Primary pack, MOQ, dispatch minimum, weights, and packs per master carton are edited on the Pack, UOM & Pricing tab — they are included when you save the product."
              : "Pack, MOQ, and master-carton counts stay in sync with the Pack, UOM & Pricing tab. Use that tab to edit them on this draft."}
          </AlertDescription>
        </Alert>
      )}

      <Section title="Usage">
        <fieldset className="flex gap-4 type-control">
          <legend className="sr-only">Usage scope</legend>
          {(["sellable", "internal_only"] as const).map((s) => (
            <label key={s} className="flex items-center gap-2">
              <input
                type="radio"
                name="usage-scope"
                checked={usageScope === s}
                onChange={() => {
                  setUsageScope(s);
                  touch("usage_scope");
                }}
              />
              {s === "sellable" ? "Sellable" : "Internal only"}
            </label>
          ))}
        </fieldset>
        {usageScope === "internal_only" && (
          <p className="type-caption text-muted-foreground">
            Internal-only items are hidden from every catalogue and storefront. They can still be
            used as BOM components.
          </p>
        )}
      </Section>

      <Section title="Defaults for this family">
        {lockedField(
          "main_department",
          "Store (form only — not saved here)",
          storeLabel(cascade.values.main_department),
          [...STORE_LABELS.keys()],
        )}
        {d.gst_chips ? (
          <fieldset className="space-y-1">
            <legend className="type-meta">GST rate (form only — not saved here)</legend>
            <div className="flex gap-2">
              {d.gst_chips.map((r) => (
                <label
                  key={r}
                  className={`cursor-pointer rounded-full border px-4 py-1 type-control tabular-nums focus-within:outline ${gstChip === r ? "bg-primary text-primary-foreground" : "bg-background"}`}
                >
                  <input
                    type="radio"
                    name="gst-chip"
                    className="sr-only"
                    checked={gstChip === r}
                    onChange={() => {
                      setGstChip(r);
                    }}
                  />
                  {r}%
                </label>
              ))}
            </div>
          </fieldset>
        ) : (
          d.gst_rate !== null &&
          lockedField(
            "gst_rate",
            "GST rate (form only — not saved here)",
            cascade.values.gst_rate ? `${cascade.values.gst_rate}%` : "",
            ["0", "5", "12", "18", "28"],
          )
        )}
        {show("dietary_type") &&
          lockedField("dietary_type", "Dietary type", cascade.values.dietary_type ?? "", DIET)}
      </Section>

      <Section title="Pack">
        {syncFromForm ? (
          <p
            className="type-meta text-muted-foreground"
            data-testid="builder-primary-pack-readonly"
          >
            Primary packing (from Pack, UOM &amp; Pricing):{" "}
            <span className="font-medium text-foreground">
              {formPackMoqBridge?.primaryPackPreview ||
                formPackMoqBridge?.primaryPackType ||
                "— not set yet —"}
            </span>
          </p>
        ) : (
          <TaxonomySelect
            id="pb-primary-pack"
            label="Primary pack (form only — not saved here)"
            kind="primary_pack_type"
            value={primaryPack}
            onChange={setPrimaryPack}
            presets={d.primary_pack_presets}
          />
        )}
        {show("carton_mapping") && primaryPack && (
          <p className="type-meta tabular-nums">
            {cartonsForPack !== null
              ? `${cartonsForPack} per carton (fixed for pack ${primaryPack})`
              : "Choose 111, 666 or 888 for the fixed carton mapping."}
          </p>
        )}
        {show("carton_fitment") && (
          <FitmentSelector
            value={fitmentId}
            onChange={(f) => {
              setFitment(f);
              setFitmentId(f?.id ?? null);
              touch("carton_fitment");
            }}
          />
        )}
        {show("pack_code") && (
          <TaxonomySelect
            id="pb-pack-code"
            label="Pack code (form only — not saved here)"
            kind="pack_code"
            value={packCode}
            onChange={setPackCode}
          />
        )}
      </Section>

      <Section title="Minimums">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1">
            <p className="type-meta">Order MOQ</p>
            <div className="flex gap-2">
              <Input
                aria-label="Order MOQ quantity"
                inputMode="decimal"
                className="tabular-nums"
                disabled={lockOrderMoq}
                value={lockOrderMoq ? (formPackMoqBridge?.moqValue ?? "") : order.value}
                onChange={(e) => {
                  if (lockOrderMoq) {
                    formPackMoqBridge?.onChange({ moqValue: e.target.value });
                    return;
                  }
                  setOrder((o) => ({ ...o, value: e.target.value }));
                  touch("order_moq");
                }}
              />
              {lockOrderMoq ? (
                <Input
                  aria-label="MOQ UOM"
                  className="max-w-[8rem]"
                  disabled
                  value={formPackMoqBridge?.moqUom ?? ""}
                />
              ) : (
                <TaxonomySelect
                  id="pb-order-uom"
                  label="UOM"
                  kind="pack_uom"
                  value={order.uom}
                  onChange={(uom) => {
                    setOrder((o) => ({ ...o, uom }));
                    touch("order_moq");
                  }}
                  presets={["kg", "pcs", "box", "carton"]}
                />
              )}
            </div>
          </div>
          <div className="space-y-1">
            <p className="type-meta">Dispatch / Shipping Minimum</p>
            <div className="flex gap-2">
              <Input
                aria-label="Dispatch minimum quantity"
                inputMode="decimal"
                className="tabular-nums"
                disabled={lockDispatch}
                value={lockDispatch ? (formPackMoqBridge?.dispatchMinValue ?? "") : dispatch.value}
                onChange={(e) => {
                  if (lockDispatch) {
                    formPackMoqBridge?.onChange({ dispatchMinValue: e.target.value });
                    return;
                  }
                  setDispatch((d0) => ({ ...d0, value: e.target.value }));
                  touch("dispatch_min");
                }}
              />
              {lockDispatch ? (
                <Input
                  aria-label="Dispatch minimum UOM"
                  className="max-w-[8rem]"
                  disabled
                  value={formPackMoqBridge?.dispatchMinUom ?? ""}
                />
              ) : (
                <TaxonomySelect
                  id="pb-dispatch-uom"
                  label="UOM"
                  kind="pack_uom"
                  value={dispatch.uom}
                  onChange={(uom) => {
                    setDispatch((d0) => ({ ...d0, uom }));
                    touch("dispatch_min");
                  }}
                  presets={["kg", "pcs", "box", "carton"]}
                />
              )}
            </div>
          </div>
        </div>
      </Section>

      <Section title="Weights">
        <div className="grid gap-4 sm:grid-cols-3">
          {show("kg_per_primary_pack") && (
            <Field id="pb-kg-pack" label="Net weight per primary pack (kg)">
              <Input
                id="pb-kg-pack"
                inputMode="decimal"
                className="tabular-nums"
                value={kgPack}
                onChange={(e) => {
                  setKgPack(e.target.value);
                  touch("kg_per_primary_pack");
                }}
              />
            </Field>
          )}
          <Field id="pb-gross-pack" label="Gross weight per pack (kg)">
            <Input
              id="pb-gross-pack"
              inputMode="decimal"
              className="tabular-nums"
              value={grossPack}
              onChange={(e) => {
                setGrossPack(e.target.value);
                touch("gross_weight_per_pack");
              }}
            />
          </Field>
          <Field
            id="pb-packs-carton"
            label={
              onDraftInputsChange
                ? "Packs per master carton"
                : "Packs per master carton (form only — not saved here)"
            }
          >
            <Input
              id="pb-packs-carton"
              inputMode="numeric"
              className="tabular-nums"
              disabled={syncFromForm && productId !== null}
              value={
                syncFromForm
                  ? (formPackMoqBridge?.packsPerMasterCarton ?? packsPerCarton)
                  : packsPerCarton
              }
              placeholder={cartonsForPack !== null ? String(cartonsForPack) : ""}
              onChange={(e) => {
                if (syncFromForm) {
                  formPackMoqBridge?.onChange({ packsPerMasterCarton: e.target.value });
                }
                setPacksPerCarton(e.target.value);
              }}
            />
          </Field>
        </div>
        <Field id="pb-gross-carton" label="Gross carton weight (kg)">
          <div className="flex items-center gap-3">
            <Input
              id="pb-gross-carton"
              inputMode="decimal"
              className="w-32 tabular-nums"
              disabled={!grossOverridden}
              value={grossOverridden ? grossCarton : (grossPreview?.toString() ?? "")}
              onChange={(e) => {
                setGrossCarton(e.target.value);
                touch("gross_carton");
              }}
            />
            <label className="type-caption flex items-center gap-2">
              <input
                type="checkbox"
                checked={grossOverridden}
                onChange={(e) => {
                  setGrossOverridden(e.target.checked);
                  touch("gross_carton");
                }}
              />
              Override calculated value
            </label>
          </div>
          <p className="type-caption text-muted-foreground">
            Calculated as packs per carton × gross pack weight + empty carton weight.
          </p>
        </Field>
      </Section>

      {(show("storage_modes") || modes.length > 0) && !d.non_edible && (
        <Section title="Storage">
          {show("storage_modes") ? (
            <fieldset className="flex gap-4 type-control">
              <legend className="sr-only">Storage modes</legend>
              {MODES.map((m) => (
                <label key={m} className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={modes.includes(m)}
                    onChange={() => {
                      toggleMode(m);
                    }}
                  />
                  {m}
                </label>
              ))}
            </fieldset>
          ) : (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setShowAlt((s) => !s);
                if (showAlt) setModes(["ambient"]);
              }}
            >
              {showAlt ? "Remove chilled / frozen" : "Add chilled or frozen storage"}
            </Button>
          )}
          {!show("storage_modes") && showAlt && (
            <fieldset className="flex gap-4 type-control">
              <legend className="sr-only">Additional storage modes</legend>
              {(["chilled", "frozen"] as const).map((m) => (
                <label key={m} className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={modes.includes(m)}
                    onChange={() => {
                      toggleMode(m);
                    }}
                  />
                  {m}
                </label>
              ))}
            </fieldset>
          )}
          {show("chilled_spec") && (
            <p className="type-meta">Chilled: set shelf life and temperature range.</p>
          )}
          {show("frozen_spec") && (
            <p className="type-meta">Frozen: set shelf life and temperature range.</p>
          )}
        </Section>
      )}

      <Section title="Export">
        <label className="type-control flex items-center gap-2">
          <input
            type="checkbox"
            checked={exportEnabled}
            onChange={(e) => {
              setExportEnabled(e.target.checked);
            }}
          />
          Export enabled
        </label>
        {show("pallet") && (
          <p className="type-meta tabular-nums" data-testid="pallet-fields">
            Cartons per pallet: {fitment?.cartons_per_pallet ?? "from the carton fitment"}
          </p>
        )}
      </Section>

      {show("quotation_cost") && (
        <Section title="Quotation-based selling">
          <Field id="pb-quote-cost" label="Cost (excl. GST)">
            <Input
              id="pb-quote-cost"
              inputMode="decimal"
              className="w-40 tabular-nums"
              value={quotationCost}
              onChange={(e) => {
                setQuotationCost(e.target.value);
              }}
            />
          </Field>
          <p className="type-caption text-muted-foreground">
            Cost and GST are recorded separately; the selling price is quoted per request.
          </p>
        </Section>
      )}

      {show("hamper_bom") && (
        <Section title="Hamper">
          <Field id="pb-hamper-mrp" label="Hamper MRP">
            <Input
              id="pb-hamper-mrp"
              inputMode="decimal"
              className="w-40 tabular-nums"
              value={hamperMrp}
              onChange={(e) => {
                setHamperMrp(e.target.value);
              }}
            />
          </Field>
          <Field id="pb-hamper-contents" label="Contents list">
            <textarea
              id="pb-hamper-contents"
              className="min-h-20 w-full rounded-md border bg-background p-2 text-sm"
              value={hamperContents}
              onChange={(e) => {
                setHamperContents(e.target.value);
              }}
            />
          </Field>
          <HamperBomTable
            components={bom}
            onChange={setBom}
            billingMode={billing}
            onBillingModeChange={(m) => {
              setBilling(m);
              touch("hamper_billing_mode");
            }}
          />
        </Section>
      )}

      {errors.length > 0 && (
        <ul role="alert" className="type-meta status-error rounded p-3">
          {errors.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      )}
      <div className="flex items-center gap-3">
        <Button
          type="button"
          onClick={() => void save()}
          disabled={saving || !hydrated || touched.size === 0}
        >
          Save builder fields
        </Button>
        <span className="type-caption text-muted-foreground">
          {hydrateError
            ? `Could not load the saved values (${hydrateError}); saving is disabled.`
            : !hydrated
              ? "Loading saved values…"
              : "Saves only the fields you changed. Controls marked “form only”, plus hamper MRP, contents, BOM rows and quotation cost, have no write path yet and are not saved here."}
        </span>
      </div>
    </div>
  );
}
