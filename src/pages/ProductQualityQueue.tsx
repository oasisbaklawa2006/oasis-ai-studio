import { AlertTriangle, CheckSquare, RefreshCw, Square } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { PageHeader } from "@/components/PageHeader";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/contexts/AuthContext";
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
import { supabase } from "@/integrations/supabase/client";
import { canAccessPage } from "@/lib/permissions";
import { writeFailure } from "@/lib/verifiedWrite";

const ISSUE_OPTIONS: { key: ProductQualityIssue; label: string }[] = [
  { key: "missing_price", label: "Missing price" },
  { key: "missing_weight", label: "Missing weight" },
  { key: "missing_gst_hsn", label: "Missing GST / HSN" },
  { key: "missing_photo", label: "Missing photo" },
  { key: "duplicate_name", label: "Duplicate / similar name" },
];

function issueLabel(issue: ProductQualityIssue): string {
  for (const option of ISSUE_OPTIONS) {
    if (option.key === issue) return option.label;
  }
  return issue;
}

type BulkPreview = {
  inputKey: string;
  field: BulkQualityField;
  changes: BulkQualityChange[];
  kept: BulkQualityChange[];
};

/** Writes one change, only while the product still holds the value shown in the preview. */
async function writeBulkChange(
  field: BulkQualityField,
  change: BulkQualityChange,
): Promise<string | null> {
  const rate = Number(change.to);
  const patch =
    field === "gst_rate" ? { gst_rate: rate, gst_percentage: rate } : { hsn_code: change.to };
  const update = supabase.from("products").update(patch).eq("id", change.productId);
  const guarded =
    change.from === null
      ? // An empty HSN may be stored as "" rather than null.
        field === "gst_rate"
        ? update.is("gst_rate", null)
        : update.or("hsn_code.is.null,hsn_code.eq.")
      : field === "gst_rate"
        ? update.eq("gst_rate", Number(change.from))
        : update.eq("hsn_code", String(change.from));
  return writeFailure(await guarded.select("id"));
}

const ProductQualityQueuePage = () => {
  const { roles } = useAuth();
  const canBulkWrite = canAccessPage(roles, "products_write");

  const [rows, setRows] = useState<ProductQualityQueueRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<ProductQualityIssue | "all">("all");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkField, setBulkField] = useState<BulkQualityField>("gst_rate");
  const [bulkValue, setBulkValue] = useState("");
  const [bulkApplying, setBulkApplying] = useState(false);
  const [overwrite, setOverwrite] = useState(false);
  const [draftPreview, setPreview] = useState<BulkPreview | null>(null);
  const [failures, setFailures] = useState<string[]>([]);

  // A preview describes one selection and value; changing either hides it.
  const inputKey = JSON.stringify([[...selected].sort(), bulkField, bulkValue, overwrite]);
  const preview = draftPreview?.inputKey === inputKey ? draftPreview : null;

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setRows(await loadProductQualityQueue());
      setSelected(new Set());
    } catch (e) {
      setRows([]);
      setError(e instanceof Error ? e.message : "Could not load quality queue.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    if (filter === "all") return rows;
    return rows.filter((r) => r.issues.includes(filter));
  }, [rows, filter]);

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

  const reviewBulk = () => {
    const normalized = normalizeBulkQualityUpdate({
      productIds: [...selected],
      field: bulkField,
      value: bulkValue,
    });
    if (!normalized.ok) {
      toast.error(normalized.error);
      return;
    }
    setFailures([]);
    setPreview({
      inputKey,
      field: normalized.field,
      ...planBulkQualityUpdate(rows, normalized, overwrite),
    });
  };

  const applyBulk = async () => {
    if (!preview) return;
    setBulkApplying(true);
    const failed: string[] = [];
    for (const change of preview.changes) {
      const reason = await writeBulkChange(preview.field, change);
      if (reason) failed.push(`${change.productName}: ${reason}`);
    }
    setBulkApplying(false);
    setPreview(null);
    toast.message(
      `Bulk apply finished: ${preview.changes.length - failed.length} updated, ${failed.length} failed.`,
    );
    await load();
    setFailures(failed);
  };

  const openSelectedEditors = () => {
    const ids = [...selected];
    if (ids.length === 0) {
      toast.error("Select at least one product.");
      return;
    }
    const maxTabs = 5;
    for (const id of ids.slice(0, maxTabs)) {
      window.open(`/products/${id}`, "_blank", "noopener,noreferrer");
    }
    if (ids.length > maxTabs) {
      toast.message(`Opened first ${maxTabs} editors — continue from the list for the rest.`);
    }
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
        Publishing and catalogue-ready approval still happen in{" "}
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
          {ISSUE_OPTIONS.map(({ key, label }) => (
            <FilterChip
              key={key}
              active={filter === key}
              onClick={() => {
                setFilter(key);
              }}
              label={label}
            />
          ))}
        </div>
        <div className="text-xs text-muted-foreground">
          {filtered.length} product{filtered.length === 1 ? "" : "s"} need attention
        </div>
      </div>

      {canBulkWrite ? (
        <section className="luxe-panel mb-4 space-y-3" aria-label="Bulk fix">
          <h2 className="text-sm font-medium">Bulk fix (operator values only)</h2>
          <p className="text-xs text-muted-foreground">
            HSN and GST updates write directly to Product Master for selected rows. Prices and
            weights must be fixed in Full Editor — the system will not guess them.
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:items-end">
            <div className="space-y-1">
              <Label htmlFor="bulk-field">Field</Label>
              <select
                id="bulk-field"
                className="h-10 w-full rounded-md border bg-background px-3 text-sm"
                value={bulkField}
                onChange={(e) => {
                  setBulkField(e.target.value as BulkQualityField);
                }}
              >
                <option value="gst_rate">GST %</option>
                <option value="hsn_code">HSN code</option>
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
                placeholder={bulkField === "gst_rate" ? "e.g. 5" : "e.g. 21069099"}
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                disabled={bulkApplying || selected.size === 0}
                onClick={reviewBulk}
              >
                Review changes for selected ({selected.size})
              </Button>
              <Button type="button" variant="outline" onClick={openSelectedEditors}>
                Open editors
              </Button>
            </div>
          </div>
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
          {preview ? (
            <div className="rounded-md border p-3 space-y-2" data-testid="bulk-preview">
              <p className="text-sm font-medium">
                {preview.changes.length} to change, {preview.kept.length} left as they are
              </p>
              <ul className="max-h-48 overflow-auto text-xs space-y-1">
                {preview.changes.map((c) => (
                  <li key={c.productId}>
                    {c.productName}: {c.from ?? "blank"} → {c.to}
                  </li>
                ))}
                {preview.kept.map((c) => (
                  <li key={c.productId} className="text-muted-foreground">
                    {c.productName}: keeps {c.from}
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
          Bulk HSN/GST apply requires product_manager or admin. You can still open each product to
          fix fields manually.
        </p>
      )}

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
                      <Badge key={issue} variant="outline" className="text-[10px]">
                        {issueLabel(issue)}
                      </Badge>
                    ))}
                  </div>
                  {row.duplicateSignals.length > 0 ? (
                    <p className="mt-2 text-[11px] text-warning">
                      Compare with:{" "}
                      {row.duplicateSignals
                        .slice(0, 3)
                        .map((s) => s.otherLabel)
                        .join("; ")}
                    </p>
                  ) : null}
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button asChild size="sm" variant="secondary">
                      <Link to={row.editPath}>Full Editor</Link>
                    </Button>
                    {row.issues.includes("missing_gst_hsn") ? (
                      <Button asChild size="sm" variant="outline">
                        <Link to={row.complianceTabPath}>Compliance tab</Link>
                      </Button>
                    ) : null}
                    {row.issues.includes("missing_photo") ? (
                      <Button asChild size="sm" variant="outline">
                        <Link to={row.mediaPath}>Add photo</Link>
                      </Button>
                    ) : null}
                  </div>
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
