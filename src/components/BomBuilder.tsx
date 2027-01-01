import { AlertTriangle, Boxes, Link2, Plus, Search, Trash2, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/contexts/AuthContext";
import { submitCatalogueDraft } from "@/features/catalogueDrafts/draftService";
import {
  BOM_TABLE_UNAVAILABLE_MESSAGE,
  probeBomTables,
} from "@/features/productAuthority/bomTableContract";
import { useBomWriteMode } from "@/features/productAuthority/bomWriteMode";
import { buildBomBuilderColumns } from "@/features/productBuilder/buildProductBuilderPayload";
import { BOM_GST_RATES, EXPORT_MATERIAL_FLAGS } from "@/features/productBuilder/contract";
import { HamperBillingPreviewCard } from "@/features/productBuilder/HamperBillingPreviewCard";
import {
  type HamperComponent,
  previewHamperBilling,
} from "@/features/productBuilder/hamperBilling";
import { supabase } from "@/integrations/supabase/client";

type BomType = "internal_bom" | "hamper_bom";

// The live Core product_bom table exists, but Studio's generated client types
// lag the canonical schema. Limit the temporary adapter to typed BOM mutations;
// Core RLS and staff permissions remain authoritative for every operation.
type BomMutationOutcome = { error: { message: string } | null };
type BomMutationPromise = PromiseLike<BomMutationOutcome>;
type BomMutationFilter = {
  eq(column: "id", value: string): BomMutationPromise;
};
type BomMutationTable = {
  insert(payload: Record<string, unknown>): BomMutationPromise;
  update(payload: Record<string, unknown>): BomMutationFilter;
  delete(): BomMutationFilter;
};
const bomMutationTable = (): BomMutationTable =>
  (supabase as unknown as { from(table: "product_bom"): BomMutationTable }).from("product_bom");

type BomItem = {
  id: string;
  product_id: string;
  component_product_id: string | null;
  component_name: string | null;
  quantity_per_unit: number | null;
  source_department: string | null;
  bom_type?: BomType | null;
  created_at: string | null;
};

type ProductOption = {
  id: string;
  name: string | null;
  sku: string | null;
  category: string | null;
};

interface Props {
  parentId: string;
  productClass?: string | null;
  bomRequired?: boolean;
}

type BomLineDraftFields = {
  component_product_id: string | null;
  component_name: string | null;
  quantity_per_unit: number;
  source_department: string | null;
  bom_type?: BomType;
};

const BOM_TYPES: { v: BomType; label: string; description: string }[] = [
  {
    v: "internal_bom",
    label: "Internal BOM",
    description: "Articles required to make one ready pack, box, jar, tin, or private-label pack.",
  },
  {
    v: "hamper_bom",
    label: "Hamper BOM",
    description:
      "Ready packs, loose products, and packaging items required to assemble one hamper.",
  },
];

const SOURCE_DEPARTMENTS = [
  { v: "ready_goods_store", label: "Ready Goods Store" },
  { v: "packing_assembly", label: "Packing & Assembly Store" },
  { v: "third_party_goods_store", label: "Third Party Goods Store" },
  { v: "external_vendor", label: "External Vendor" },
];

const emptyDraft = () => ({
  component_product_id: null as string | null,
  component_name: "",
  quantity_per_unit: "1",
  source_department: "",
  // Product Builder v1 flags (Core #726); written only on the direct product_bom path.
  net_content_weight_kg: "",
  must_be_premade: "",
  is_primary_food_pack: "",
  export_material_flag: "",
  tax_hsn_override: "",
  tax_gst_rate_override: "",
});

type BuilderFlagRow = {
  id: string;
  net_content_weight_kg: number | null;
  must_be_premade: boolean | null;
  is_primary_food_pack: boolean | null;
  export_material_flag: string | null;
  tax_hsn_override: string | null;
  tax_gst_rate_override: number | null;
};
type ComponentTaxRow = {
  id: string;
  mrp: number | null;
  gst_rate: number | null;
  gst_percentage: number | null;
  hsn_code: string | null;
};
// Best-effort reads: the new columns exist only once Core #726 is deployed, so any error hides
// the flag UI instead of breaking the existing BOM list.
type LooseTable = {
  select(cols: string): {
    eq(col: string, v: string): PromiseLike<{ data: unknown; error: { message: string } | null }>;
    in(col: string, v: string[]): PromiseLike<{ data: unknown; error: { message: string } | null }>;
  };
};
const looseTable = (name: string): LooseTable =>
  (supabase as unknown as { from(t: string): LooseTable }).from(name);

const Select = ({
  label,
  value,
  onChange,
  options,
  placeholder,
  disabled,
}: {
  label: string;
  value: string | null | undefined;
  onChange: (value: string | null) => void;
  options: { v: string; label: string }[];
  placeholder?: string;
  disabled?: boolean;
}) => (
  <select
    aria-label={label}
    className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm disabled:opacity-50"
    value={value ?? ""}
    onChange={(e) => onChange(e.target.value || null)}
    disabled={disabled}
  >
    <option value="">{placeholder ?? "— Select —"}</option>
    {options.map((o) => (
      <option key={o.v} value={o.v}>
        {o.label}
      </option>
    ))}
  </select>
);

const defaultBomTypeForClass = (productClass?: string | null): BomType => {
  if (productClass === "gift_hamper") return "hamper_bom";
  return "internal_bom";
};

const formatDepartment = (value?: string | null) => {
  if (!value) return "—";

  const found = SOURCE_DEPARTMENTS.find((d) => d.v === value);
  return found?.label || value.replace(/_/g, " ");
};

const productDisplayName = (p: ProductOption) => p.name || p.sku || p.id;

const buildCatalogueDraftPayload = (
  productId: string,
  fields: BomLineDraftFields,
  includeBomType: boolean,
): Record<string, unknown> => {
  const payload: Record<string, unknown> = {
    scope: "product_bom_line",
    product_id: productId,
    component_product_id: fields.component_product_id,
    component_name: fields.component_name,
    quantity_per_unit: fields.quantity_per_unit,
    source_department: fields.source_department,
  };

  if (includeBomType && fields.bom_type) {
    payload.bom_type = fields.bom_type;
  }

  return payload;
};

const bomLineFieldsFromItem = (item: BomItem): BomLineDraftFields => ({
  component_product_id: item.component_product_id,
  component_name: item.component_name,
  quantity_per_unit: Number(item.quantity_per_unit ?? 1),
  source_department: item.source_department,
  bom_type: (item.bom_type as BomType) || "internal_bom",
});

const isMissingBomTypeColumnError = (message?: string | null) => {
  const m = String(message || "").toLowerCase();
  return m.includes("bom_type") || m.includes("schema cache");
};

export function BomBuilder({ parentId, productClass, bomRequired }: Props) {
  const { roles, user } = useAuth();
  const { writeMode, canMutate } = useBomWriteMode(user?.id ?? null, roles);
  const [items, setItems] = useState<BomItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [showAdd, setShowAdd] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState(emptyDraft());
  const [selectedBomType, setSelectedBomType] = useState<BomType>(() =>
    defaultBomTypeForClass(productClass),
  );
  const [supportsBomType, setSupportsBomType] = useState<boolean | null>(null);
  const [builderFlags, setBuilderFlags] = useState<Record<string, BuilderFlagRow> | null>(null);
  const [componentTax, setComponentTax] = useState<Record<string, ComponentTaxRow>>({});
  const [hamperBillingMode, setHamperBillingMode] = useState<
    "itemized_by_gst" | "combined_single_line"
  >("itemized_by_gst");
  const [bomTableUnavailable, setBomTableUnavailable] = useState<string | null>(null);

  const [productSearch, setProductSearch] = useState("");
  const [productOptions, setProductOptions] = useState<ProductOption[]>([]);
  const [productSearchLoading, setProductSearchLoading] = useState(false);

  useEffect(() => {
    setSelectedBomType(defaultBomTypeForClass(productClass));
  }, [productClass]);

  useEffect(() => {
    void probeBomTables().then((probe) => {
      setBomTableUnavailable(probe.errorMessage);
    });
  }, []);

  const load = useCallback(async () => {
    if (!parentId) return;

    setLoading(true);

    const probe = await probeBomTables();
    if (!probe.runtimeTableAvailable) {
      setBomTableUnavailable(probe.errorMessage ?? BOM_TABLE_UNAVAILABLE_MESSAGE);
      setItems([]);
      setLoading(false);
      return;
    }
    setBomTableUnavailable(null);

    const withBomType = await supabase
      .from("product_bom")
      .select(
        "id, product_id, component_product_id, component_name, quantity_per_unit, source_department, bom_type, created_at",
      )
      .eq("product_id", parentId)
      .order("created_at", { ascending: true });

    if (!withBomType.error) {
      setSupportsBomType(true);
      setItems((withBomType.data ?? []) as BomItem[]);
      setLoading(false);
      return;
    }

    if (!isMissingBomTypeColumnError(withBomType.error.message)) {
      toast.error(withBomType.error.message);
      setItems([]);
      setLoading(false);
      return;
    }

    const fallback = await supabase
      .from("product_bom")
      .select(
        "id, product_id, component_product_id, component_name, quantity_per_unit, source_department, created_at",
      )
      .eq("product_id", parentId)
      .order("created_at", { ascending: true });

    if (fallback.error) {
      toast.error(fallback.error.message);
      setItems([]);
      setLoading(false);
      return;
    }

    setSupportsBomType(false);
    setItems(
      ((fallback.data ?? []) as BomItem[]).map((item) => ({
        ...item,
        bom_type: "internal_bom",
      })),
    );
    setLoading(false);
  }, [parentId]);

  const loadBuilderExtras = useCallback(async () => {
    if (!parentId) return;
    const flags = await looseTable("product_bom")
      .select(
        "id, net_content_weight_kg, must_be_premade, is_primary_food_pack, export_material_flag, tax_hsn_override, tax_gst_rate_override",
      )
      .eq("product_id", parentId);
    if (flags.error) {
      setBuilderFlags(null);
    } else {
      setBuilderFlags(
        Object.fromEntries(((flags.data ?? []) as BuilderFlagRow[]).map((r) => [r.id, r])),
      );
    }
    const mode = await looseTable("products").select("hamper_billing_mode").eq("id", parentId);
    const row = Array.isArray(mode.data)
      ? (mode.data[0] as { hamper_billing_mode?: string } | undefined)
      : undefined;
    if (!mode.error && row?.hamper_billing_mode === "combined_single_line") {
      setHamperBillingMode("combined_single_line");
    } else {
      setHamperBillingMode("itemized_by_gst");
    }
  }, [parentId]);

  useEffect(() => {
    void load();
    void loadBuilderExtras();
  }, [load, loadBuilderExtras]);

  useEffect(() => {
    const ids = [
      ...new Set(items.map((i) => i.component_product_id).filter((v): v is string => !!v)),
    ];
    if (!ids.length) {
      setComponentTax({});
      return;
    }
    let cancelled = false;
    void looseTable("products")
      .select("id, mrp, gst_rate, gst_percentage, hsn_code")
      .in("id", ids)
      .then((res) => {
        if (cancelled || res.error) return;
        setComponentTax(
          Object.fromEntries(((res.data ?? []) as ComponentTaxRow[]).map((r) => [r.id, r])),
        );
      });
    return () => {
      cancelled = true;
    };
  }, [items]);

  const hamperComponents = useMemo<HamperComponent[]>(
    () =>
      items
        .filter((i) => (i.bom_type ?? "internal_bom") === "hamper_bom")
        .map((i) => {
          const tax = i.component_product_id ? componentTax[i.component_product_id] : undefined;
          const flags = builderFlags?.[i.id];
          return {
            name: i.component_name ?? i.component_product_id ?? "Component",
            quantity: Number(i.quantity_per_unit ?? 1),
            mrp: tax?.mrp ?? null,
            gst_rate: tax?.gst_rate ?? tax?.gst_percentage ?? null,
            hsn_code: tax?.hsn_code ?? null,
            is_primary_food_pack: flags?.is_primary_food_pack ?? false,
            tax_gst_rate_override: flags?.tax_gst_rate_override ?? null,
            tax_hsn_override: flags?.tax_hsn_override ?? null,
          };
        }),
    [items, componentTax, builderFlags],
  );
  const hamperPreview = useMemo(
    () =>
      hamperComponents.length ? previewHamperBilling(hamperBillingMode, hamperComponents) : null,
    [hamperComponents, hamperBillingMode],
  );

  const searchProducts = async () => {
    if (submitting) return;

    const q = productSearch.trim();

    if (q.length < 2) {
      toast.error("Type at least 2 characters to search products.");
      return;
    }

    setProductSearchLoading(true);

    const safeQ = q.replace(/%/g, "").replace(/,/g, " ");

    const { data, error } = await supabase
      .from("products")
      .select("id, name, sku, category")
      .or(`name.ilike.%${safeQ}%,sku.ilike.%${safeQ}%,category.ilike.%${safeQ}%`)
      .neq("id", parentId)
      .order("name", { ascending: true })
      .limit(12);

    if (error) {
      toast.error(error.message);
      setProductOptions([]);
      setProductSearchLoading(false);
      return;
    }

    setProductOptions((data ?? []) as ProductOption[]);
    setProductSearchLoading(false);
  };

  const setD = (key: string, value: string | null) => {
    setDraft((d) => ({ ...d, [key]: value }));
  };

  const pickProduct = (p: ProductOption) => {
    setDraft((d) => ({
      ...d,
      component_product_id: p.id,
      component_name: productDisplayName(p),
    }));
    setProductSearch("");
    setProductOptions([]);
  };

  const clearPickedProduct = () => {
    setDraft((d) => ({
      ...d,
      component_product_id: null,
    }));
  };

  const startAdd = () => {
    setDraft(emptyDraft());
    setEditingId(null);
    setShowAdd(true);
    setProductSearch("");
    setProductOptions([]);
  };

  const startEdit = (item: BomItem) => {
    setSelectedBomType((item.bom_type as BomType) || selectedBomType);
    setDraft({
      component_product_id: item.component_product_id,
      component_name: item.component_name ?? "",
      quantity_per_unit:
        item.quantity_per_unit === null || item.quantity_per_unit === undefined
          ? "1"
          : String(item.quantity_per_unit),
      source_department: item.source_department ?? "",
      ...(() => {
        const f = builderFlags?.[item.id];
        return {
          net_content_weight_kg:
            f?.net_content_weight_kg != null ? String(f.net_content_weight_kg) : "",
          must_be_premade: f?.must_be_premade == null ? "" : String(f.must_be_premade),
          is_primary_food_pack:
            f?.is_primary_food_pack == null ? "" : String(f.is_primary_food_pack),
          export_material_flag: f?.export_material_flag ?? "",
          tax_hsn_override: f?.tax_hsn_override ?? "",
          tax_gst_rate_override:
            f?.tax_gst_rate_override != null ? String(f.tax_gst_rate_override) : "",
        };
      })(),
    });
    setEditingId(item.id);
    setShowAdd(true);
    setProductSearch("");
    setProductOptions([]);
  };

  const cancel = () => {
    setDraft(emptyDraft());
    setEditingId(null);
    setShowAdd(false);
    setProductSearch("");
    setProductOptions([]);
  };

  const validateDraft = () => {
    if (!draft.component_product_id && !draft.component_name.trim()) {
      return "Component name or linked product is required.";
    }

    if (!draft.quantity_per_unit || Number(draft.quantity_per_unit) <= 0) {
      return "Quantity per unit must be greater than 0.";
    }

    if (!draft.source_department) {
      return "Source department is required.";
    }

    return null;
  };

  const buildDirectPayload = () => {
    const payload: Record<string, unknown> = {
      product_id: parentId,
      component_product_id: draft.component_product_id || null,
      component_name: draft.component_name.trim() || null,
      quantity_per_unit: Number(draft.quantity_per_unit),
      source_department: draft.source_department || null,
    };

    if (supportsBomType !== false) {
      payload.bom_type = selectedBomType;
    }

    // Product Builder v1 flags are only offered (and written) once Core exposes the columns.
    if (builderFlags !== null) {
      const toBool = (v: string) => (v === "true" ? true : v === "false" ? false : undefined);
      Object.assign(
        payload,
        buildBomBuilderColumns({
          net_content_weight_kg: draft.net_content_weight_kg,
          must_be_premade: toBool(draft.must_be_premade),
          is_primary_food_pack: toBool(draft.is_primary_food_pack),
          export_material_flag: draft.export_material_flag as never,
          tax_hsn_override: draft.tax_hsn_override,
          tax_gst_rate_override: draft.tax_gst_rate_override,
        }),
      );
    }

    return payload;
  };

  const buildFormLineFields = (): BomLineDraftFields => ({
    component_product_id: draft.component_product_id || null,
    component_name: draft.component_name.trim() || null,
    quantity_per_unit: Number(draft.quantity_per_unit),
    source_department: draft.source_department || null,
    bom_type: selectedBomType,
  });

  const save = async () => {
    if (!canMutate || submitting) return;

    const validationError = validateDraft();

    if (validationError) {
      toast.error(validationError);
      return;
    }

    setSubmitting(true);
    try {
      if (writeMode === "direct") {
        const payload = buildDirectPayload();

        const result = editingId
          ? await bomMutationTable().update(payload).eq("id", editingId)
          : await bomMutationTable().insert(payload);

        if (result.error) {
          toast.error(result.error.message);
          return;
        }

        toast.success(editingId ? "BOM component updated" : "BOM component added");
        cancel();
        await load();
        await loadBuilderExtras();
        return;
      }

      const draftPayload = buildCatalogueDraftPayload(
        parentId,
        buildFormLineFields(),
        supportsBomType !== false,
      );

      const res = await submitCatalogueDraft({
        draftType: "bom",
        operation: editingId ? "update" : "create",
        payload: draftPayload,
        targetRecordId: editingId,
      });

      if (!res.ok) {
        toast.error(res.message);
        return;
      }

      toast.success(
        editingId
          ? "BOM line change submitted for approval."
          : "BOM line submitted for approval. Approved BOM changes will appear here after review.",
      );
      cancel();
    } catch (error) {
      // Builder flag validation (HSN/GST/weights) fails closed before any write.
      toast.error(error instanceof Error ? error.message : "BOM line could not be saved.");
    } finally {
      setSubmitting(false);
    }
  };

  const remove = async (item: BomItem) => {
    if (!canMutate || submitting) return;
    if (!confirm("Remove this BOM component?")) return;

    setSubmitting(true);
    try {
      if (writeMode === "direct") {
        const { error } = await bomMutationTable().delete().eq("id", item.id);

        if (error) {
          toast.error(error.message);
          return;
        }

        toast.success("BOM component removed");
        await load();
        return;
      }

      const res = await submitCatalogueDraft({
        draftType: "bom",
        operation: "delete_request",
        payload: buildCatalogueDraftPayload(
          parentId,
          bomLineFieldsFromItem(item),
          supportsBomType !== false,
        ),
        targetRecordId: item.id,
      });

      if (!res.ok) {
        toast.error(res.message);
        return;
      }

      toast.success(
        "Delete request submitted for approval. This BOM line stays visible until review.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  const visibleItems = useMemo(() => {
    if (supportsBomType === false) return items;
    return items.filter((item) => (item.bom_type || "internal_bom") === selectedBomType);
  }, [items, selectedBomType, supportsBomType]);

  const warnings = useMemo(() => {
    const list: string[] = [];

    if (supportsBomType === false) {
      list.push(
        "BOM type column is not active yet. Run the bom_type SQL to separate Internal BOM and Hamper BOM rows.",
      );
    }

    if (bomRequired && visibleItems.length === 0) {
      list.push("BOM is marked required but no components exist yet for the selected BOM type.");
    }

    if (
      productClass === "gift_hamper" &&
      selectedBomType === "hamper_bom" &&
      visibleItems.length === 0
    ) {
      list.push("Hamper product should have a Hamper BOM before approval.");
    }

    if (
      productClass === "ready_pack" &&
      selectedBomType === "internal_bom" &&
      visibleItems.length === 0
    ) {
      list.push("Ready pack should have an Internal BOM before approval.");
    }

    return list;
  }, [bomRequired, productClass, selectedBomType, supportsBomType, visibleItems.length]);

  const groupedCounts = useMemo(() => {
    return visibleItems.reduce<Record<string, number>>((acc, item) => {
      const key = item.source_department || "unspecified";
      acc[key] = (acc[key] || 0) + 1;
      return acc;
    }, {});
  }, [visibleItems]);

  const selectedTypeMeta = BOM_TYPES.find((type) => type.v === selectedBomType) ?? BOM_TYPES[0];

  const bomAuthority = useMemo(() => {
    if (bomTableUnavailable) {
      return {
        label: "Unavailable",
        detail: bomTableUnavailable,
        className: "border-destructive/40 bg-destructive/10",
        iconClass: "text-destructive",
      };
    }
    if (visibleItems.length > 0) {
      return {
        label: "Saved",
        detail: `${visibleItems.length} component line(s) persisted in product_bom`,
        className: "border-success/40 bg-success/10",
        iconClass: "text-success",
      };
    }
    if (bomRequired) {
      return {
        label: "Missing",
        detail: "BOM is required for this product class but no lines are saved yet",
        className: "border-destructive/40 bg-destructive/10",
        iconClass: "text-destructive",
      };
    }
    return {
      label: "Optional",
      detail: "No BOM lines saved — not required for this product class",
      className: "border-muted bg-muted/20",
      iconClass: "text-muted-foreground",
    };
  }, [bomRequired, visibleItems.length, bomTableUnavailable]);

  return (
    <div className="space-y-4">
      <div
        className={`rounded-lg border p-3 text-xs flex gap-2 items-start ${bomAuthority.className}`}
      >
        <AlertTriangle className={`h-4 w-4 mt-0.5 shrink-0 ${bomAuthority.iconClass}`} />
        <div>
          <div className="font-medium text-foreground">BOM authority: {bomAuthority.label}</div>
          <div className="text-muted-foreground mt-0.5">{bomAuthority.detail}</div>
          <div className="text-muted-foreground mt-1">
            Internal BOM builds one ready pack. Hamper BOM assembles hampers from ready packs and
            packaging.
          </div>
        </div>
      </div>

      <div className="grid gap-2 sm:grid-cols-2">
        {BOM_TYPES.map((type) => (
          <button
            key={type.v}
            type="button"
            onClick={() => {
              setSelectedBomType(type.v);
              setShowAdd(false);
              setEditingId(null);
              setDraft(emptyDraft());
            }}
            className={`rounded-lg border p-3 text-left transition ${
              selectedBomType === type.v
                ? "border-primary bg-primary/10"
                : "bg-background hover:bg-muted/50"
            }`}
          >
            <div className="text-sm font-medium">{type.label}</div>
            <div className="text-xs text-muted-foreground mt-1">{type.description}</div>
          </button>
        ))}
      </div>

      <div className="rounded-md border bg-muted/30 p-3 text-xs text-muted-foreground">
        Selected: <span className="font-medium text-foreground">{selectedTypeMeta.label}</span> —{" "}
        {selectedTypeMeta.description}
      </div>

      {writeMode === "draft" && (
        <p className="text-xs text-muted-foreground leading-relaxed">
          BOM line changes are submitted for approval. Approved BOM changes will appear here after
          review.
        </p>
      )}

      {warnings.length > 0 && (
        <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs space-y-1">
          {[...new Set(warnings)].map((warning) => (
            <div key={warning}>⚠️ {warning}</div>
          ))}
        </div>
      )}

      <div className="grid sm:grid-cols-3 gap-3">
        <div className="card-elevated p-4">
          <div className="text-xs uppercase text-muted-foreground">Components</div>
          <div className="text-xl font-semibold">{visibleItems.length}</div>
        </div>

        <div className="card-elevated p-4 sm:col-span-2">
          <div className="text-xs uppercase text-muted-foreground mb-2">Source routing</div>
          <div className="flex flex-wrap gap-1.5">
            {Object.keys(groupedCounts).length === 0 ? (
              <span className="text-xs text-muted-foreground">No routing yet</span>
            ) : (
              Object.entries(groupedCounts).map(([department, count]) => (
                <Badge key={department} variant="outline" className="text-xs">
                  <Boxes className="h-3 w-3 mr-1" />
                  {formatDepartment(department)}: {count}
                </Badge>
              ))
            )}
          </div>
        </div>
      </div>

      <div className="space-y-2">
        {loading ? (
          <div className="text-sm text-muted-foreground">Loading BOM…</div>
        ) : visibleItems.length === 0 ? (
          <div className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground text-center">
            No {selectedTypeMeta.label} components yet.
          </div>
        ) : (
          visibleItems.map((item) => (
            <div key={item.id} className="card-elevated p-4 flex gap-3 items-start">
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <div className="font-medium truncate">
                    {item.component_name || "Unnamed component"}
                  </div>

                  <Badge variant="outline" className="text-xs">
                    {BOM_TYPES.find((type) => type.v === (item.bom_type || "internal_bom"))
                      ?.label || "Internal BOM"}
                  </Badge>

                  {item.component_product_id && (
                    <Badge variant="secondary" className="text-xs">
                      <Link2 className="h-3 w-3 mr-1" />
                      linked product
                    </Badge>
                  )}
                </div>

                <div className="text-xs text-muted-foreground mt-1">
                  Qty per unit:{" "}
                  <span className="font-medium text-foreground">
                    {item.quantity_per_unit ?? "—"}
                  </span>
                </div>

                <div className="text-xs text-muted-foreground mt-1">
                  Source:{" "}
                  <span className="font-medium text-foreground">
                    {formatDepartment(item.source_department)}
                  </span>
                </div>

                {item.component_product_id && (
                  <div className="text-xs text-muted-foreground mt-1 font-mono">
                    Linked product ID: {item.component_product_id}
                  </div>
                )}
              </div>

              {canMutate && (
                <div className="flex gap-1 shrink-0">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => startEdit(item)}
                    disabled={submitting}
                  >
                    Edit
                  </Button>
                  <Button
                    aria-label="Remove component"
                    size="sm"
                    variant="ghost"
                    onClick={() => remove(item)}
                    disabled={submitting}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              )}
            </div>
          ))
        )}
      </div>

      {!showAdd && canMutate && (
        <Button onClick={startAdd} disabled={submitting}>
          <Plus className="h-4 w-4 mr-1" />
          Add {selectedTypeMeta.label} component
        </Button>
      )}

      {hamperPreview && <HamperBillingPreviewCard preview={hamperPreview} />}

      {showAdd && canMutate && (
        <div className="card-elevated p-5 space-y-4 border-primary/30">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-lg">
              {editingId ? "Edit" : "Add"} {selectedTypeMeta.label} component
            </h3>
            <Button
              aria-label="Close component form"
              size="icon"
              variant="ghost"
              onClick={cancel}
              disabled={submitting}
            >
              <X className="h-4 w-4" />
            </Button>
          </div>

          <div className="rounded-md border bg-muted/30 p-3 text-xs text-muted-foreground">
            {writeMode === "draft" ? (
              <>
                Changes submit a BOM line draft for approval. Fields: component link or name,
                quantity per unit, source department
                {supportsBomType === false ? "." : ", and BOM type."}
              </>
            ) : (
              <>
                Supported columns: product_id, component_product_id, component_name,
                quantity_per_unit, source_department
                {supportsBomType === false ? "." : ", bom_type."}
              </>
            )}
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2 space-y-2">
              <Label className="text-xs">BOM type</Label>
              <Select
                label="BOM type"
                value={selectedBomType}
                onChange={(value: BomType) => setSelectedBomType(value)}
                options={BOM_TYPES}
                disabled={submitting}
              />
            </div>

            <div className="sm:col-span-2 space-y-2">
              <Label className="text-xs">Linked product optional</Label>

              {draft.component_product_id ? (
                <div className="flex items-center gap-2 rounded-md border p-2 text-sm">
                  <Link2 className="h-4 w-4 text-muted-foreground" />
                  <span className="flex-1 truncate">{draft.component_name}</span>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={clearPickedProduct}
                    disabled={submitting}
                  >
                    Clear link
                  </Button>
                </div>
              ) : (
                <>
                  <div className="flex gap-2">
                    <Input
                      aria-label="Search linked product"
                      value={productSearch}
                      onChange={(e) => setProductSearch(e.target.value)}
                      placeholder="Search product by name, SKU, or category…"
                      disabled={submitting}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          searchProducts();
                        }
                      }}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      onClick={searchProducts}
                      disabled={productSearchLoading || submitting}
                    >
                      <Search className="h-4 w-4 mr-1" />
                      {productSearchLoading ? "Searching…" : "Search"}
                    </Button>
                  </div>

                  {productOptions.length > 0 && (
                    <div className="rounded-md border divide-y max-h-64 overflow-auto">
                      {productOptions.map((product) => (
                        <button
                          key={product.id}
                          type="button"
                          className="w-full text-left px-3 py-2 hover:bg-muted/60"
                          onClick={() => pickProduct(product)}
                          disabled={submitting}
                        >
                          <div className="text-sm font-medium truncate">
                            {productDisplayName(product)}
                          </div>
                          <div className="text-xs text-muted-foreground truncate">
                            {product.sku || "No SKU"}
                            {product.category ? ` · ${product.category}` : ""}
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>

            <div className="sm:col-span-2 space-y-1">
              <Label className="text-xs">Component name</Label>
              <Input
                aria-label="Component name"
                value={draft.component_name}
                onChange={(e) => setD("component_name", e.target.value)}
                placeholder="Example: Acrylic box, Pistachio Baklawa, Ribbon, Tray"
                disabled={submitting}
              />
            </div>

            <div className="space-y-1">
              <Label className="text-xs">Quantity per unit</Label>
              <Input
                aria-label="Quantity per unit"
                type="number"
                min="0"
                step="0.001"
                value={draft.quantity_per_unit}
                onChange={(e) => setD("quantity_per_unit", e.target.value)}
                disabled={submitting}
              />
            </div>

            <div className="space-y-1">
              <Label className="text-xs">Source department</Label>
              <Select
                label="Source department"
                value={draft.source_department}
                onChange={(value: string) => setD("source_department", value)}
                options={SOURCE_DEPARTMENTS}
                disabled={submitting}
              />
            </div>
          </div>

          {builderFlags !== null && writeMode === "direct" && (
            <div className="grid sm:grid-cols-3 gap-3" data-testid="bom-builder-flags">
              <div className="space-y-1">
                <Label className="text-xs">Net content weight (kg)</Label>
                <Input
                  aria-label="Net content weight (kg)"
                  type="number"
                  min="0"
                  step="0.001"
                  value={draft.net_content_weight_kg}
                  onChange={(e) => {
                    setD("net_content_weight_kg", e.target.value);
                  }}
                  disabled={submitting}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Must be premade</Label>
                <select
                  aria-label="Must be premade"
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                  value={draft.must_be_premade}
                  onChange={(e) => {
                    setD("must_be_premade", e.target.value);
                  }}
                  disabled={submitting}
                >
                  <option value="">Keep current</option>
                  <option value="true">Yes</option>
                  <option value="false">No</option>
                </select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Primary food pack (5% GST default)</Label>
                <select
                  aria-label="Primary food pack (5% GST default)"
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                  value={draft.is_primary_food_pack}
                  onChange={(e) => {
                    setD("is_primary_food_pack", e.target.value);
                  }}
                  disabled={submitting}
                >
                  <option value="">Keep current</option>
                  <option value="true">Yes</option>
                  <option value="false">No</option>
                </select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Export material</Label>
                <select
                  aria-label="Export material"
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                  value={draft.export_material_flag}
                  onChange={(e) => {
                    setD("export_material_flag", e.target.value);
                  }}
                  disabled={submitting}
                >
                  <option value="">Keep current</option>
                  {EXPORT_MATERIAL_FLAGS.map((f) => (
                    <option key={f} value={f}>
                      {f.replace(/_/g, " ")}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">HSN override</Label>
                <Input
                  aria-label="HSN override"
                  value={draft.tax_hsn_override}
                  onChange={(e) => {
                    setD("tax_hsn_override", e.target.value);
                  }}
                  disabled={submitting}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">GST override (%)</Label>
                <select
                  aria-label="GST override (%)"
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                  value={draft.tax_gst_rate_override}
                  onChange={(e) => {
                    setD("tax_gst_rate_override", e.target.value);
                  }}
                  disabled={submitting}
                >
                  <option value="">Use component rate</option>
                  {BOM_GST_RATES.map((r) => (
                    <option key={r} value={String(r)}>
                      {r}%
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          <div className="flex gap-2 justify-end">
            <Button variant="outline" onClick={cancel} disabled={submitting}>
              Cancel
            </Button>
            <Button onClick={save} disabled={submitting}>
              {submitting ? "Submitting…" : `${editingId ? "Update" : "Add"} component`}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
