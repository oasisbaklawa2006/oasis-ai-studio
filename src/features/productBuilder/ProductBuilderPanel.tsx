import { useEffect, useMemo, useState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import type { ProductArchetype } from "./archetypeCascade";
import {
  DIETARY_TYPES,
  HAMPER_BILLING_MODES,
  type ProductBuilderForm,
  STORAGE_MODES,
  type StorageMode,
  type TaxonomyKind,
} from "./contract";
import {
  addTaxonomyOption,
  type CartonFitment,
  fetchActiveCartonFitments,
  inheritedCartonDimensions,
  previewGrossCartonWeightKg,
} from "./coreRpc";
import { isFieldVisible } from "./visibility";

const selectClass =
  "flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm";

type Props = {
  archetype: ProductArchetype;
  value: ProductBuilderForm;
  onChange: (next: ProductBuilderForm) => void;
  /** Carton quantity per master carton, when known, for the live gross-weight preview. */
  cartonQty?: number | null;
  disabled?: boolean;
};

/** Inline "+ Add New": admins create active options, everyone else creates pending_approval. */
export function AddNewTaxonomyOption({ kind, label }: { kind: TaxonomyKind; label: string }) {
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const submit = async () => {
    if (!value.trim()) return;
    setBusy(true);
    setMessage(null);
    try {
      const row = await addTaxonomyOption(kind, value.trim());
      setMessage(
        row.status === "pending_approval"
          ? `"${row.value}" was saved as pending approval and will not appear in dropdowns until an admin approves it.`
          : `"${row.value}" was added.`,
      );
      setValue("");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not add the option.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-1">
      <div className="flex gap-2">
        <Input
          aria-label={`New ${label}`}
          placeholder={`+ Add new ${label}`}
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
          }}
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={busy || !value.trim()}
          onClick={submit}
        >
          Add
        </Button>
      </div>
      {message ? <p className="text-xs text-muted-foreground">{message}</p> : null}
    </div>
  );
}

export function ProductBuilderPanel({
  archetype,
  value,
  onChange,
  cartonQty = null,
  disabled,
}: Props) {
  const [fitments, setFitments] = useState<CartonFitment[]>([]);
  const [fitmentError, setFitmentError] = useState<string | null>(null);
  const show = (field: Parameters<typeof isFieldVisible>[1]) => isFieldVisible(archetype, field);
  const wantsFitment = isFieldVisible(archetype, "carton_fitment");
  const set = (patch: Partial<ProductBuilderForm>) => {
    onChange({ ...value, ...patch });
  };

  useEffect(() => {
    if (!wantsFitment) return;
    let cancelled = false;
    fetchActiveCartonFitments()
      .then((rows) => {
        if (!cancelled) setFitments(rows);
      })
      .catch((e) => {
        if (!cancelled) {
          setFitmentError(e instanceof Error ? e.message : "Could not load fitments.");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [wantsFitment]);

  const fitment = useMemo(
    () => fitments.find((f) => f.id === value.carton_fitment_id) ?? null,
    [fitments, value.carton_fitment_id],
  );
  const dims = inheritedCartonDimensions(fitment);
  const gross = previewGrossCartonWeightKg(
    cartonQty,
    value.gross_weight_per_pack_kg ? Number(value.gross_weight_per_pack_kg) : null,
    fitment?.empty_carton_weight_kg ?? null,
  );

  const toggleMode = (mode: StorageMode, on: boolean) => {
    const current = value.storage_modes ?? [];
    const next = on ? [...new Set([...current, mode])] : current.filter((m) => m !== mode);
    set({
      storage_modes: next,
      storage_specs: (value.storage_specs ?? []).filter((s) => next.includes(s.mode)),
    });
  };
  const patchSpec = (mode: StorageMode, patch: Record<string, string>) => {
    const specs = value.storage_specs ?? [];
    const existing = specs.find((s) => s.mode === mode);
    set({
      storage_specs: existing
        ? specs.map((s) => (s.mode === mode ? { ...s, ...patch } : s))
        : [...specs, { mode, ...patch }],
    });
  };
  const specFor = (mode: StorageMode) => (value.storage_specs ?? []).find((s) => s.mode === mode);

  return (
    <div className="space-y-4" data-testid="product-builder-panel">
      {show("usage_scope") && (
        <div className="flex items-center justify-between rounded-md border p-3">
          <div>
            <Label htmlFor="pb-usage-scope">Internal only</Label>
            <p className="text-xs text-muted-foreground">
              Internal-only SKUs stay out of Retail and B2B storefronts but can be used in hamper
              BOMs.
            </p>
          </div>
          <Switch
            id="pb-usage-scope"
            checked={value.usage_scope === "internal_only"}
            disabled={disabled}
            onCheckedChange={(on) => {
              set({ usage_scope: on ? "internal_only" : "sellable" });
            }}
          />
        </div>
      )}

      {show("storage_modes") && (
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Storage modes</legend>
          {STORAGE_MODES.map((mode) => {
            const on = (value.storage_modes ?? []).includes(mode);
            const spec = specFor(mode);
            return (
              <div key={mode} className="space-y-2">
                <label className="flex items-center gap-2 text-sm capitalize">
                  <input
                    type="checkbox"
                    checked={on}
                    disabled={disabled}
                    onChange={(e) => {
                      toggleMode(mode, e.target.checked);
                    }}
                  />
                  {mode}
                </label>
                {on && show("storage_specs") && (
                  <div className="grid grid-cols-2 gap-2 pl-6 sm:grid-cols-4">
                    <Input
                      aria-label={`${mode} shelf life days`}
                      placeholder="Shelf life (days)"
                      inputMode="numeric"
                      value={spec?.shelf_life_days ?? ""}
                      onChange={(e) => {
                        patchSpec(mode, { shelf_life_days: e.target.value });
                      }}
                    />
                    <Input
                      aria-label={`${mode} min temp`}
                      placeholder="Min °C"
                      inputMode="decimal"
                      value={spec?.temp_min_c ?? ""}
                      onChange={(e) => {
                        patchSpec(mode, { temp_min_c: e.target.value });
                      }}
                    />
                    <Input
                      aria-label={`${mode} max temp`}
                      placeholder="Max °C"
                      inputMode="decimal"
                      value={spec?.temp_max_c ?? ""}
                      onChange={(e) => {
                        patchSpec(mode, { temp_max_c: e.target.value });
                      }}
                    />
                    <Input
                      aria-label={`${mode} handling`}
                      placeholder="Handling"
                      value={spec?.handling_instructions ?? ""}
                      onChange={(e) => {
                        patchSpec(mode, { handling_instructions: e.target.value });
                      }}
                    />
                  </div>
                )}
              </div>
            );
          })}
        </fieldset>
      )}

      {show("dietary_type") && (
        <div className="space-y-1">
          <Label htmlFor="pb-dietary">Dietary type</Label>
          <select
            id="pb-dietary"
            className={selectClass}
            disabled={disabled}
            value={value.dietary_type ?? ""}
            onChange={(e) => {
              set({ dietary_type: e.target.value as ProductBuilderForm["dietary_type"] });
            }}
          >
            <option value="">Select…</option>
            {DIETARY_TYPES.map((d) => (
              <option key={d} value={d}>
                {d.replace(/_/g, " ")}
              </option>
            ))}
          </select>
        </div>
      )}

      {show("order_moq") && (
        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1">
            <Label htmlFor="pb-moq">Order MOQ</Label>
            <div className="flex gap-2">
              <Input
                id="pb-moq"
                inputMode="decimal"
                value={value.order_moq_value ?? ""}
                onChange={(e) => {
                  set({ order_moq_value: e.target.value });
                }}
              />
              <Input
                aria-label="Order MOQ unit"
                placeholder="unit"
                value={value.order_moq_uom ?? ""}
                onChange={(e) => {
                  set({ order_moq_uom: e.target.value });
                }}
              />
            </div>
          </div>
          {show("dispatch_min") && (
            <div className="space-y-1">
              <Label htmlFor="pb-dispatch">Dispatch minimum</Label>
              <div className="flex gap-2">
                <Input
                  id="pb-dispatch"
                  inputMode="decimal"
                  value={value.dispatch_min_qty ?? ""}
                  onChange={(e) => {
                    set({ dispatch_min_qty: e.target.value });
                  }}
                />
                <Input
                  aria-label="Dispatch minimum unit"
                  placeholder="unit"
                  value={value.dispatch_min_uom ?? ""}
                  onChange={(e) => {
                    set({ dispatch_min_uom: e.target.value });
                  }}
                />
              </div>
            </div>
          )}
        </div>
      )}

      {show("carton_fitment") && (
        <div className="space-y-2">
          <Label htmlFor="pb-fitment">Carton fitment</Label>
          <select
            id="pb-fitment"
            className={selectClass}
            disabled={disabled}
            value={value.carton_fitment_id ?? ""}
            onChange={(e) => {
              set({ carton_fitment_id: e.target.value, carton_fitment_code: "" });
            }}
          >
            <option value="">Select active fitment…</option>
            {fitments.map((f) => (
              <option key={f.id} value={f.id}>
                {f.fitment_code} · v{f.version} · {f.pack_code}
              </option>
            ))}
          </select>
          {fitmentError ? <p className="text-xs text-destructive">{fitmentError}</p> : null}
          {dims ? (
            <p className="text-xs text-muted-foreground" data-testid="pb-fitment-dims">
              Inherited carton: {dims.length_cm} × {dims.width_cm} × {dims.height_cm} cm · pack code{" "}
              {fitment?.pack_code}
            </p>
          ) : null}
          <AddNewTaxonomyOption kind="pack_code" label="pack code" />
        </div>
      )}

      {(show("gross_weight_per_pack_kg") || show("gross_carton_weight_kg")) && (
        <div className="grid grid-cols-2 gap-2">
          {show("gross_weight_per_pack_kg") && (
            <div className="space-y-1">
              <Label htmlFor="pb-gwp">Gross weight per pack (kg)</Label>
              <Input
                id="pb-gwp"
                inputMode="decimal"
                value={value.gross_weight_per_pack_kg ?? ""}
                onChange={(e) => {
                  set({ gross_weight_per_pack_kg: e.target.value });
                }}
              />
            </div>
          )}
          {show("gross_carton_weight_kg") && (
            <div className="space-y-1">
              <Label htmlFor="pb-gcw">Gross carton weight override (kg)</Label>
              <Input
                id="pb-gcw"
                inputMode="decimal"
                placeholder={gross !== null ? `Computed ${gross}` : "Computed by Core"}
                value={value.gross_carton_weight_kg ?? ""}
                onChange={(e) => {
                  set({ gross_carton_weight_kg: e.target.value });
                }}
              />
            </div>
          )}
        </div>
      )}

      {show("hamper_billing_mode") && (
        <fieldset className="space-y-1">
          <legend className="text-sm font-medium">Hamper billing</legend>
          {HAMPER_BILLING_MODES.map((mode) => (
            <label key={mode} className="flex items-center gap-2 text-sm">
              <input
                type="radio"
                name="pb-hamper-billing"
                checked={(value.hamper_billing_mode || "itemized_by_gst") === mode}
                disabled={disabled}
                onChange={() => {
                  set({ hamper_billing_mode: mode });
                }}
              />
              {mode === "itemized_by_gst"
                ? "Itemized by GST rate (default)"
                : "Combined single line"}
            </label>
          ))}
          {value.hamper_billing_mode === "combined_single_line" && (
            <Alert variant="destructive">
              <AlertDescription>
                Combined single line bills the whole hamper at the highest component GST rate (18%
                when mixed with decor or other 18% items).
              </AlertDescription>
            </Alert>
          )}
        </fieldset>
      )}
    </div>
  );
}
