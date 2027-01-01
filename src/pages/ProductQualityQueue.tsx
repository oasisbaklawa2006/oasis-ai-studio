import { AlertTriangle, CheckSquare, RefreshCw, Square } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { PageHeader } from "@/components/PageHeader";
import { BulkDescriptions } from "@/components/productQuality/BulkDescriptions";
import { ProductValuesEditor } from "@/components/productQuality/ProductValuesEditor";
import { QueueRowFix } from "@/components/productQuality/QueueRowFix";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/contexts/AuthContext";
import { draftTableMap } from "@/features/catalogueDrafts/draftTableMap";
import { resolveChannelRuleWriteMode } from "@/features/productAuthority/channelRuleWriteMode";
import type { ProductQualityQueueRow } from "@/features/productQuality/productQualityQueue";
import {
  type BulkQualityChange,
  type BulkQualityField,
  normalizeBulkQualityUpdate,
  planBulkQualityUpdate,
} from "@/features/productQuality/productQualityQueue";
import {
  loadProductQualityQueue,
  type ProductQualityIssue,
} from "@/features/productQuality/productQualityQueueLoader";
import {
  defaultPriceUnit,
  loadPendingPrices,
  type PendingPrice,
  PRICE_CHANNEL_OPTIONS,
  PRICE_UNITS,
  pendingPriceLabel,
  priceError,
  priceGst,
  submitPrice,
  weightError,
  writeTaxField,
  writeWeight,
} from "@/features/productQuality/qualityFixes";
import { useAiUsePermission } from "@/features/studioAccess/useAiUsePermission";
import { canAccessPage } from "@/lib/permissions";
import { plainError } from "@/lib/plainError";

const ISSUE_OPTIONS: { key: ProductQualityIssue; label: string }[] = [
  { key: "missing_price", label: "Missing price" },
  { key: "missing_weight", label: "Missing weight" },
  { key: "missing_gst_hsn", label: "Missing GST / HSN" },
  { key: "missing_photo", label: "Missing photo" },
  { key: "duplicate_name", label: "Duplicate / similar name" },
  { key: "missing_description", label: "Missing description" },
];

function issueLabel(issue: ProductQualityIssue): string {
  for (const option of ISSUE_OPTIONS) {
    if (option.key === issue) return option.label;
  }
  return issue;
}

type BulkField = BulkQualityField | "price" | "piece_weight" | "pack_weight";

const BULK_FIELDS: { value: BulkField; label: string; placeholder: string }[] = [
  { value: "price", label: "Price (sent for approval)", placeholder: "₹ amount" },
  { value: "piece_weight", label: "Weight of one piece (g)", placeholder: "grams" },
  { value: "pack_weight", label: "Net weight of one pack (g)", placeholder: "grams" },
  { value: "gst_rate", label: "GST %", placeholder: "e.g. 5" },
  { value: "hsn_code", label: "HSN code", placeholder: "e.g. 21069099" },
];

/** One product's part of a bulk apply. `write` returns why it failed, or null. */
type BulkStep = {
  productId: string;
  productName: string;
  text: string;
  write?: () => Promise<string | null>;
};

type BulkPreview = { inputKey: string; changes: BulkStep[]; kept: BulkStep[] };

const ProductQualityQueuePage = () => {
  const { roles } = useAuth();
  const canWrite = canAccessPage(roles, "products_write");
  const canDraft = useAiUsePermission() === true && canWrite;
  const [canPrice, setCanPrice] = useState(false);
  const [canMoq, setCanMoq] = useState(false);
  const [editing, setEditing] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState("");
  const [pendingPrices, setPendingPrices] = useState<Map<string, PendingPrice[]>>(new Map());

  const [rows, setRows] = useState<ProductQualityQueueRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<ProductQualityIssue | "all" | "everything">("all");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [chosenField, setBulkField] = useState<BulkField>("price");
  const [bulkChannel, setBulkChannel] = useState("b2b");
  const [bulkUnit, setBulkUnit] = useState("");
  const [bulkGst, setBulkGst] = useState("");
  const [bulkTaxInclusive, setBulkTaxInclusive] = useState(false);
  const [bulkValue, setBulkValue] = useState("");
  const [bulkApplying, setBulkApplying] = useState(false);
  const [overwrite, setOverwrite] = useState(false);
  const [draftPreview, setPreview] = useState<BulkPreview | null>(null);
  const [failures, setFailures] = useState<string[]>([]);

  const bulkFields = BULK_FIELDS.filter((f) => (f.value === "price" ? canPrice : canWrite));
  const activeField = bulkFields.find((f) => f.value === chosenField) ?? bulkFields.at(0);
  const bulkField = activeField?.value ?? chosenField;

  // A preview describes one selection and value; changing either hides it.
  const inputKey = JSON.stringify([
    [...selected].sort(),
    bulkField,
    bulkValue,
    overwrite,
    bulkChannel,
    bulkUnit,
    bulkGst,
    bulkTaxInclusive,
  ]);
  const preview = draftPreview?.inputKey === inputKey ? draftPreview : null;

  // A quiet reload keeps the list, the scroll position and what is half typed.
  const load = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    setError(null);
    try {
      const [next, waiting] = await Promise.all([loadProductQualityQueue(), loadPendingPrices()]);
      setRows(next);
      setPendingPrices(waiting);
      setSelected((prev) => (quiet ? prev : new Set()));
    } catch (e) {
      setRows([]);
      setError(`The quality queue could not be loaded. ${plainError(e)}`);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: re-check permission when roles change
  useEffect(() => {
    let current = true;
    void resolveChannelRuleWriteMode(draftTableMap.pricing.permission).then((mode) => {
      if (current) setCanPrice(mode === "draft");
    });
    void resolveChannelRuleWriteMode(draftTableMap.moq.permission).then((mode) => {
      if (current) setCanMoq(mode === "draft");
    });
    return () => {
      current = false;
    };
  }, [roles]);

  const filtered = useMemo(() => {
    const wanted = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (wanted && !`${r.productName} ${r.sku}`.toLowerCase().includes(wanted)) return false;
      // An open editor keeps its product listed after the last issue is fixed.
      if (filter === "everything" || editing.has(r.productId)) return true;
      return filter === "all" ? r.issues.length > 0 : r.issues.includes(filter);
    });
  }, [rows, filter, search, editing]);

  const toggleEditing = (id: string) => {
    setEditing((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const hiddenSelected = selected.size - filtered.filter((r) => selected.has(r.productId)).length;

  const toggleAll = () => {
    if (selected.size === filtered.length) {
      setSelected(new Set());
      return;
    }
    setSelected(new Set(filtered.map((r) => r.productId)));
  };

  const toggleOne = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const planTax = (field: BulkQualityField): Omit<BulkPreview, "inputKey"> | string => {
    const normalized = normalizeBulkQualityUpdate({
      productIds: [...selected],
      field,
      value: bulkValue,
    });
    if (!normalized.ok) return normalized.error;
    const plan = planBulkQualityUpdate(rows, normalized, overwrite);
    const step = (c: BulkQualityChange): BulkStep => ({
      productId: c.productId,
      productName: c.productName,
      text: `${c.from ?? "blank"} → ${c.to}`,
      write: () => writeTaxField(field, c),
    });
    return {
      changes: plan.changes.map(step),
      kept: plan.kept.map((c) => ({
        productId: c.productId,
        productName: c.productName,
        text: `keeps ${c.from}`,
      })),
    };
  };

  const planWeightOrPrice = (): Omit<BulkPreview, "inputKey"> | string => {
    if (selected.size === 0) return "Select at least one product.";
    if (!bulkValue.trim()) return "Enter a value — the system will not guess it.";
    if (bulkField !== "price") {
      const invalid = weightError(bulkValue);
      if (invalid) return invalid;
    }
    const changes: BulkStep[] = [];
    const kept: BulkStep[] = [];
    for (const row of rows) {
      if (!selected.has(row.productId)) continue;
      const base = { productId: row.productId, productName: row.productName };
      if (bulkField === "piece_weight" || bulkField === "pack_weight") {
        const basis = bulkField === "piece_weight" ? "piece" : "pack";
        if (!row.issues.includes("missing_weight")) {
          kept.push({ ...base, text: "already has a weight" });
          continue;
        }
        changes.push({
          ...base,
          text: `${Number(bulkValue)} g per ${basis}`,
          write: () => writeWeight(row, basis, bulkValue),
        });
        continue;
      }
      if (!row.issues.includes("missing_price")) {
        kept.push({ ...base, text: "already has a price" });
        continue;
      }
      const waiting = pendingPrices.get(row.productId)?.find((p) => p.channel === bulkChannel);
      if (waiting) {
        kept.push({ ...base, text: pendingPriceLabel(waiting) });
        continue;
      }
      const input = {
        channel: bulkChannel,
        amount: bulkValue,
        uom: bulkUnit || defaultPriceUnit(row, bulkChannel),
        gstRate: bulkGst,
        taxInclusive: bulkTaxInclusive,
      };
      const invalid = priceError(row, input);
      if (invalid) {
        kept.push({ ...base, text: `not sent: ${invalid}` });
        continue;
      }
      const gst = priceGst(row, bulkGst);
      changes.push({
        ...base,
        text: `${bulkChannel.toUpperCase()} ₹${Number(bulkValue)} per ${input.uom}, GST ${
          gst === null ? "not set" : `${gst}%`
        } ${bulkTaxInclusive ? "included" : "extra"}`,
        write: async () => {
          const result = await submitPrice(row, input);
          if (!result.ok) return result.reason;
          return result.alreadyPending
            ? "not sent, a price is already waiting for approval in Central"
            : null;
        },
      });
    }
    return { changes, kept };
  };

  const reviewBulk = () => {
    const plan =
      bulkField === "gst_rate" || bulkField === "hsn_code"
        ? planTax(bulkField)
        : planWeightOrPrice();
    if (typeof plan === "string") {
      toast.error(plan);
      return;
    }
    setFailures([]);
    setPreview({ inputKey, ...plan });
  };

  const applyBulk = async () => {
    if (!preview) return;
    setBulkApplying(true);
    const failed: string[] = [];
    for (const change of preview.changes) {
      let reason: string | null | undefined;
      try {
        reason = await change.write?.();
      } catch (e) {
        reason = e instanceof Error ? e.message : "could not be confirmed";
      }
      if (reason) failed.push(`${change.productName}: ${reason}`);
    }
    setBulkApplying(false);
    setPreview(null);
    const verb = bulkField === "price" ? "sent for approval" : "updated";
    toast.message(
      `Bulk apply finished: ${preview.changes.length - failed.length} ${verb}, ${failed.length} failed.`,
    );
    await load(true);
    setSelected(new Set());
    setFailures(failed);
  };

  return (
    <>
      <PageHeader
        title="Product quality queue"
        subtitle="Fix missing price, weight, GST/HSN, photos, and duplicate names. Values are never invented — a person approves every change."
        actions={
          <Button variant="outline" size="sm" onClick={() => void load()} disabled={loading}>
            <RefreshCw className="h-4 w-4 mr-1" />
            Refresh
          </Button>
        }
      />

      <p className="mb-4 text-xs text-muted-foreground">
        Prices are approved in Oasis Central. Publishing and catalogue-ready approval still happen
        in{" "}
        <Link to="/approvals" className="underline underline-offset-2">
          Approval Inbox
        </Link>{" "}
        and Full Editor readiness gates — this queue is for staff cleanup only.
      </p>

      {error ? (
        <div className="mb-4 flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
          <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
          <ReleaseText message={error} />
        </div>
      ) : null}

      <div className="luxe-panel mb-4 space-y-3">
        <div className="flex flex-wrap gap-1.5">
          <FilterChip
            active={filter === "all"}
            onClick={() => {
              setFilter("all");
            }}
            label="All issues"
          />
          <FilterChip
            active={filter === "everything"}
            onClick={() => {
              setFilter("everything");
            }}
            label="All products"
          />
          {ISSUE_OPTIONS.map(({ key, label }) => (
            <FilterChip
              key={key}
              active={filter === key}
              onClick={() => {
                setFilter(key);
                // The bulk field follows what is being looked at.
                if (key === "missing_price") setBulkField("price");
                if (key === "missing_weight") setBulkField("piece_weight");
                if (key === "missing_gst_hsn") setBulkField("hsn_code");
              }}
              label={label}
            />
          ))}
        </div>
        <Input
          aria-label="Search products"
          placeholder="Search by name or SKU"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
          }}
        />
        <div className="text-xs text-muted-foreground">
          {filtered.length} product{filtered.length === 1 ? "" : "s"}
          {filter === "everything" ? "" : " need attention"}
        </div>
      </div>

      {!loading && !error && filtered.length === 0 ? (
        <p className="mb-4 text-sm">
          {rows.length === 0
            ? "There are no active products in this database."
            : "Nothing to fix here. Choose All products to edit any product."}
        </p>
      ) : null}

      {filtered.length === 0 && failures.length === 0 ? null : canWrite || canPrice ? (
        <section className="luxe-panel mb-4 space-y-3" aria-label="Bulk fix">
          <h2 className="text-sm font-medium">Bulk fix (operator values only)</h2>
          <p className="text-xs text-muted-foreground">
            One value for all selected products. Weight, HSN and GST save straight away; prices are
            sent to Central for approval. Names and photos are fixed on each product below.
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:items-end">
            <div className="space-y-1">
              <Label htmlFor="bulk-field">Field</Label>
              <select
                id="bulk-field"
                className="h-10 w-full rounded-md border bg-background px-3 text-sm"
                value={bulkField}
                onChange={(e) => {
                  setBulkField(e.target.value as BulkField);
                  setBulkValue("");
                }}
              >
                {bulkFields.map((f) => (
                  <option key={f.value} value={f.value}>
                    {f.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="bulk-value">Value you approve</Label>
              <Input
                id="bulk-value"
                value={bulkValue}
                onChange={(e) => {
                  setBulkValue(e.target.value);
                }}
                placeholder={activeField?.placeholder}
              />
            </div>
          </div>
          {bulkField === "price" ? (
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <select
                aria-label="Bulk price type"
                className="h-9 rounded-md border bg-background px-2"
                value={bulkChannel}
                onChange={(e) => {
                  setBulkChannel(e.target.value);
                  setBulkTaxInclusive(
                    PRICE_CHANNEL_OPTIONS.find((o) => o.value === e.target.value)?.taxInclusive ??
                      false,
                  );
                }}
              >
                {PRICE_CHANNEL_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
              <select
                aria-label="Bulk price is per"
                className="h-9 rounded-md border bg-background px-2"
                value={bulkUnit}
                onChange={(e) => {
                  setBulkUnit(e.target.value);
                }}
              >
                <option value="">each product's unit</option>
                {PRICE_UNITS.map((u) => (
                  <option key={u} value={u}>
                    per {u}
                  </option>
                ))}
              </select>
              <Input
                aria-label="Bulk price GST %"
                className="h-9 w-48"
                inputMode="decimal"
                placeholder="GST % (blank: product's)"
                value={bulkGst}
                onChange={(e) => {
                  setBulkGst(e.target.value);
                }}
              />
              <select
                aria-label="Bulk GST in price"
                className="h-9 rounded-md border bg-background px-2"
                value={bulkTaxInclusive ? "included" : "extra"}
                onChange={(e) => {
                  setBulkTaxInclusive(e.target.value === "included");
                }}
              >
                <option value="extra">GST extra</option>
                <option value="included">GST included</option>
              </select>
            </div>
          ) : null}
          {bulkField === "gst_rate" || bulkField === "hsn_code" ? (
            <label className="flex items-center gap-2 text-xs text-muted-foreground">
              <input
                type="checkbox"
                checked={overwrite}
                onChange={(e) => {
                  setOverwrite(e.target.checked);
                }}
              />
              Also overwrite products that already have a value
            </label>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              disabled={bulkApplying || selected.size === 0}
              onClick={reviewBulk}
            >
              Review changes for selected ({selected.size})
            </Button>
            {hiddenSelected > 0 ? (
              <p role="status" className="self-center text-xs text-warning">
                {hiddenSelected} selected {hiddenSelected === 1 ? "product is" : "products are"}{" "}
                hidden by the current search or filter.
              </p>
            ) : null}
          </div>
          {preview ? (
            <div className="rounded-md border p-3 space-y-2" data-testid="bulk-preview">
              <p className="text-sm font-medium">
                {preview.changes.length} to change, {preview.kept.length} left as they are
              </p>
              <ul className="max-h-48 overflow-auto text-xs space-y-1">
                {preview.changes.map((c) => (
                  <li key={c.productId}>
                    {c.productName}: {c.text}
                  </li>
                ))}
                {preview.kept.map((c) => (
                  <li key={c.productId} className="text-muted-foreground">
                    {c.productName}: {c.text}
                  </li>
                ))}
              </ul>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  disabled={bulkApplying || preview.changes.length === 0}
                  onClick={() => {
                    void applyBulk();
                  }}
                >
                  Confirm {preview.changes.length} change{preview.changes.length === 1 ? "" : "s"}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  disabled={bulkApplying}
                  onClick={() => {
                    setPreview(null);
                  }}
                >
                  Cancel
                </Button>
              </div>
            </div>
          ) : null}
          {failures.length > 0 ? (
            <div role="alert" className="text-xs text-destructive">
              <p className="font-medium">Not saved:</p>
              <ul>
                {failures.map((f) => (
                  <li key={f}>{f}</li>
                ))}
              </ul>
            </div>
          ) : null}
        </section>
      ) : (
        <p className="mb-4 text-xs text-muted-foreground">
          Editing from this queue requires product_manager or admin. You can still open each product
          in Full Editor.
        </p>
      )}

      {canDraft && filter === "missing_description" ? (
        <BulkDescriptions
          rows={filtered.filter((r) => selected.has(r.productId))}
          onSaved={() => load(true)}
        />
      ) : null}

      {loading ? (
        <p className="text-sm text-muted-foreground">Loading queue…</p>
      ) : (
        <div className="space-y-2">
          <button
            type="button"
            className="inline-flex items-center gap-2 text-xs text-muted-foreground hover:text-foreground"
            onClick={toggleAll}
          >
            {selected.size === filtered.length && filtered.length > 0 ? (
              <CheckSquare className="h-4 w-4" />
            ) : (
              <Square className="h-4 w-4" />
            )}
            Select all visible
          </button>

          {filtered.map((row) => (
            <article key={row.productId} className="luxe-panel min-w-0">
              <div className="flex gap-3 min-w-0">
                <button
                  type="button"
                  className="mt-1 shrink-0 text-muted-foreground"
                  aria-label={`Select ${row.productName}`}
                  onClick={() => {
                    toggleOne(row.productId);
                  }}
                >
                  {selected.has(row.productId) ? (
                    <CheckSquare className="h-4 w-4" />
                  ) : (
                    <Square className="h-4 w-4" />
                  )}
                </button>
                <div className="min-w-0 flex-1">
                  <div className="font-medium truncate">{row.productName}</div>
                  <div className="text-xs font-mono text-muted-foreground truncate">{row.sku}</div>
                  <div className="mt-2 flex flex-wrap gap-1">
                    {row.issues.map((issue) => (
                      <Badge key={issue} variant="outline" className="text-xs">
                        {issueLabel(issue)}
                      </Badge>
                    ))}
                  </div>
                  {row.duplicateSignals.length > 0 ? (
                    <p className="mt-2 text-xs text-warning">
                      Compare with:{" "}
                      {row.duplicateSignals
                        .slice(0, 3)
                        .map((s) => s.otherLabel)
                        .join("; ")}
                    </p>
                  ) : null}
                  {editing.has(row.productId) ? (
                    <ProductValuesEditor
                      row={row}
                      pending={pendingPrices.get(row.productId) ?? []}
                      canWrite={canWrite}
                      canPrice={canPrice}
                      canMoq={canMoq}
                      onSaved={() => load(true)}
                    />
                  ) : row.issues.length > 0 ? (
                    <QueueRowFix
                      row={row}
                      pending={pendingPrices.get(row.productId) ?? []}
                      canWrite={canWrite}
                      canPrice={canPrice}
                      onSaved={() => load(true)}
                    />
                  ) : null}
                  {canWrite || canPrice || canMoq ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="mr-3 mt-2"
                      onClick={() => {
                        toggleEditing(row.productId);
                      }}
                    >
                      {editing.has(row.productId) ? "Close editor" : "Edit all values"}
                    </Button>
                  ) : null}
                  <Link
                    to={row.editPath}
                    className="mt-2 inline-block text-xs text-muted-foreground underline underline-offset-2"
                  >
                    Full Editor
                  </Link>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </>
  );
};

function FilterChip({
  active,
  label,
  onClick,
}: {
  active: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <Button
      size="sm"
      variant={active ? "default" : "outline"}
      className="text-xs"
      onClick={onClick}
    >
      {label}
    </Button>
  );
}

function ReleaseText({ message }: { message: string }) {
  const coreHint =
    message.includes("column") || message.includes("permission")
      ? " If this is a schema or permission gap, route the contract to Core (no migrations in AI Studio)."
      : "";
  return (
    <span>
      {message}
      {coreHint}
    </span>
  );
}

export default ProductQualityQueuePage;
