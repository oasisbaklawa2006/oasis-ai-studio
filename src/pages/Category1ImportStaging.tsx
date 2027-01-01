import { ArrowRight, Download, Upload } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { PageHeader } from "@/components/PageHeader";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { detectExistingProductDuplicates } from "@/features/category1Import/duplicateDetection";
import { withCategoryTax } from "@/features/category1Import/menuTaxonomyRows";
import { parseCategory1File } from "@/features/category1Import/parseFile";
import {
  newBatchId,
  submitCategory1StagingBatch,
} from "@/features/category1Import/submitStagingBatch";
import type {
  ParseFileResult,
  StagedCategory1Row,
  SubmitBatchResult,
} from "@/features/category1Import/types";
import {
  clearUploadProgress,
  loadUploadProgress,
  saveUploadProgress,
} from "@/features/category1Import/uploadProgress";

/** Served from /public — downloadable import template (not auto-loaded). */
export const CATEGORY1_IMPORT_TEMPLATE_URL = "/templates/category1-import-template.csv";
export const CATEGORY1_IMPORT_TEMPLATE_FILENAME = "category1-import-template.csv";

const GST_RATES = ["0", "5", "18", "40"];

const STATUSES = [
  { key: "new", label: "New", className: "bg-success/10 text-success border-success/20" },
  { key: "check", label: "Check", className: "bg-warning/10 text-warning border-warning/40" },
  {
    key: "existing",
    label: "Already there",
    className: "bg-muted text-muted-foreground border-border",
  },
  {
    key: "blocked",
    label: "Cannot send",
    className: "bg-destructive/10 text-destructive border-destructive/30",
  },
  { key: "update", label: "Update", className: "bg-accent/10 text-accent-text border-accent/20" },
  { key: "sent", label: "Sent", className: "bg-success/10 text-success border-success/20" },
] as const;
type Status = (typeof STATUSES)[number]["key"];

function StatusBadge({ status }: { status: Status }) {
  const shown = STATUSES.find((entry) => entry.key === status);
  return (
    <Badge variant="outline" className={`shrink-0 ${shown?.className ?? ""}`}>
      {shown?.label}
    </Badge>
  );
}

function statusOf(row: StagedCategory1Row): Status {
  if (row.duplicates.some((d) => d.kind === "existing_name" || d.kind === "waiting_draft"))
    return "existing";
  if (!row.canSubmit) return "blocked";
  if (row.duplicates.some((d) => d.kind === "existing_sku")) return "update";
  return row.issues.length ? "check" : "new";
}

/** Name matches start unticked, so that uploading a whole menu does not add them a second time. */
const tickNew = (rows: StagedCategory1Row[]) =>
  new Set(
    rows.filter((r) => ["new", "check", "update"].includes(statusOf(r))).map((r) => r.row.rowIndex),
  );

function CategoryTaxForm({
  category,
  amount,
  onFill,
}: {
  category: string;
  amount: number;
  onFill: (hsn: string, gst: number) => void;
}) {
  const [hsn, setHsn] = useState("");
  const [gst, setGst] = useState("");
  const valid = /^\d{4,8}$/.test(hsn) && GST_RATES.includes(gst);
  return (
    <form
      className="flex flex-wrap items-center gap-2 text-sm"
      onSubmit={(e) => {
        e.preventDefault();
        if (valid) onFill(hsn, Number(gst));
      }}
    >
      <span className="w-full sm:w-64">
        {category} ({amount})
      </span>
      <Input
        className="w-36"
        inputMode="numeric"
        placeholder="HSN code"
        aria-label={`HSN code for ${category}`}
        value={hsn}
        onChange={(e) => {
          setHsn(e.target.value.trim());
        }}
      />
      <select
        className="h-10 rounded-md border border-input bg-background px-3"
        aria-label={`GST rate for ${category}`}
        value={gst}
        onChange={(e) => {
          setGst(e.target.value);
        }}
      >
        <option value="">GST %</option>
        {GST_RATES.map((rate) => (
          <option key={rate} value={rate}>
            {rate}%
          </option>
        ))}
      </select>
      <Button type="submit" size="sm" variant="outline" disabled={!valid}>
        Fill in
      </Button>
    </form>
  );
}

export default function Category1ImportStaging() {
  const [parsed, setParsed] = useState<ParseFileResult | null>(null);
  const [staged, setStaged] = useState<StagedCategory1Row[]>([]);
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [result, setResult] = useState<SubmitBatchResult | null>(null);
  const [selected, setSelected] = useState<ReadonlySet<number>>(new Set());
  const [sent, setSent] = useState<ReadonlySet<number>>(new Set());
  const [filter, setFilter] = useState<Status | "all">("all");

  const [restored, setRestored] = useState(false);

  // Bring back the file after a reload, checking again which rows already reached approval.
  useEffect(() => {
    const saved = loadUploadProgress();
    if (!saved) return;
    let current = true;
    setLoading(true);
    const show = (checked: StagedCategory1Row[], tick: boolean) => {
      if (!current) return;
      const done = new Set(saved.sent);
      setParsed(saved.parsed);
      setStaged(checked);
      setSent(done);
      setSelected(new Set(tick ? [...tickNew(checked)].filter((i) => !done.has(i)) : []));
      setRestored(true);
      setLoading(false);
    };
    detectExistingProductDuplicates(saved.staged).then(
      (checked) => {
        show(checked, true);
      },
      () => {
        show(saved.staged, false);
        toast.error("Could not check for products you already have. Nothing is ticked.");
      },
    );
    return () => {
      current = false;
    };
  }, []);

  useEffect(() => {
    if (parsed) saveUploadProgress(parsed, staged, sent);
  }, [parsed, staged, sent]);

  const sending = progress !== null;
  useEffect(() => {
    if (!sending) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => {
      window.removeEventListener("beforeunload", warn);
    };
  }, [sending]);

  const rows = useMemo(
    () =>
      staged.map((entry) => ({
        entry,
        index: entry.row.rowIndex,
        status: sent.has(entry.row.rowIndex) ? ("sent" as const) : statusOf(entry),
      })),
    [staged, sent],
  );
  const count = (status: Status) => rows.filter((r) => r.status === status).length;
  const toSend = rows.filter(
    (r) => selected.has(r.index) && r.status !== "sent" && r.entry.canSubmit,
  );
  const missingHsn = useMemo(() => {
    const categories = new Map<string, number>();
    for (const { entry, status } of rows) {
      if (status !== "blocked" || !entry.issues.some((i) => i.code === "missing_hsn_code"))
        continue;
      const category = entry.row.category ?? "";
      categories.set(category, (categories.get(category) ?? 0) + 1);
    }
    return [...categories];
  }, [rows]);

  const fillTax = (category: string, hsn: string, gst: number) => {
    const filled = withCategoryTax(staged, category, hsn, gst);
    setStaged(filled);
    const now = tickNew(filled.filter((r) => r.row.category === category));
    setSelected((prev) => new Set([...prev, ...now]));
  };
  const unread = (parsed?.staged[0]?.columnMappings ?? []).filter(
    (m) => m.targetField === "ignored" && m.authorityColumn.trim(),
  );

  const onFile = async (file: File | null) => {
    if (!file) return;
    setLoading(true);
    setRestored(false);
    clearUploadProgress();
    setResult(null);
    setSent(new Set());
    setFilter("all");
    try {
      const next = await parseCategory1File(file);
      const checked = await detectExistingProductDuplicates(next.staged);
      setParsed(next);
      setStaged(checked);
      setSelected(tickNew(checked));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "The file could not be read");
      setParsed(null);
      setStaged([]);
    } finally {
      setLoading(false);
    }
  };

  const submitSelected = async () => {
    if (!parsed || !toSend.length) return;
    setProgress({ done: 0, total: toSend.length });
    try {
      const outcome = await submitCategory1StagingBatch({
        batchId: newBatchId(),
        fileName: parsed.fileName,
        rows: toSend.map((r) => r.entry),
        onProgress: (done) => {
          setProgress({ done, total: toSend.length });
        },
      });
      setResult(outcome);
      const failed = new Set(outcome.failed.map((f) => f.rowIndex));
      setSent(
        (prev) => new Set([...prev, ...toSend.map((r) => r.index).filter((i) => !failed.has(i))]),
      );
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "The products could not be sent");
    } finally {
      setProgress(null);
    }
  };

  const toggle = (index: number, on: boolean) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (on) next.add(index);
      else next.delete(index);
      return next;
    });
  };

  return (
    <>
      <PageHeader
        title="Menu upload"
        subtitle="Add many products at once from an Excel or CSV file. Nothing reaches buyers until it is approved."
      />

      <div className="card-elevated p-4 mb-6 space-y-3">
        <label htmlFor="menu-file" className="block text-sm font-medium">
          Product file (.xlsx, .csv or .json)
        </label>
        <Input
          id="menu-file"
          type="file"
          accept=".xlsx,.csv,.json"
          disabled={loading || progress !== null}
          onChange={(e) => {
            void onFile(e.target.files?.[0] ?? null);
            // Lets the same file be chosen again after it was corrected.
            e.target.value = "";
          }}
        />
        {loading && (
          <p role="status" className="text-sm text-muted-foreground">
            Reading the file and checking for products you already have…
          </p>
        )}
        <p className="text-sm text-muted-foreground">
          The file needs a product name and a category for every row. HSN and GST are filled in for
          Arabic and Fusion Sweets; other categories need their own.{" "}
          <a
            href={CATEGORY1_IMPORT_TEMPLATE_URL}
            download={CATEGORY1_IMPORT_TEMPLATE_FILENAME}
            className="text-accent-text inline-flex items-center gap-1 underline"
          >
            <Download className="h-3 w-3" aria-hidden />
            Download a template
          </a>
        </p>
      </div>

      {result && (
        <div role="status" className="card-elevated p-4 mb-6 space-y-2">
          <p className="font-medium">
            {result.submitted} {result.submitted === 1 ? "product" : "products"} sent for approval
            {result.failed.length > 0 && `, ${result.failed.length} not sent`}.
          </p>
          {result.failed.slice(0, 5).map((f) => (
            <p key={f.rowIndex} className="text-sm text-destructive">
              Row {f.rowIndex}: {f.message}
            </p>
          ))}
          <Link
            to="/approvals"
            className="text-accent-text inline-flex items-center gap-1 underline"
          >
            Open the approval inbox <ArrowRight className="h-4 w-4" aria-hidden />
          </Link>
        </div>
      )}

      {staged.length > 0 && parsed && (
        <>
          {restored && (
            <p role="status" className="mb-4 text-sm text-muted-foreground">
              Restored {parsed.fileName} after the page reloaded.
            </p>
          )}
          <div className="mb-4 flex flex-wrap items-center gap-2">
            {[{ key: "all" as const, label: "All" }, ...STATUSES]
              .filter(({ key }) => key === "all" || count(key) > 0)
              .map(({ key, label }) => (
                <Button
                  key={key}
                  size="sm"
                  variant={filter === key ? "default" : "outline"}
                  aria-pressed={filter === key}
                  onClick={() => {
                    setFilter(key);
                  }}
                >
                  {label} ({key === "all" ? rows.length : count(key)})
                </Button>
              ))}
          </div>
          {unread.length > 0 && (
            <p className="mb-4 text-sm text-warning">
              Columns not used: {unread.map((m) => m.authorityColumn).join(", ")}. Rename them as in
              the template if they should be.
            </p>
          )}

          {missingHsn.length > 0 && (
            <div className="card-elevated mb-4 space-y-3 p-4">
              <p className="text-sm">
                <span className="font-medium">These categories need an HSN code and GST rate.</span>{" "}
                Ask your accountant, then enter them once for all rows of the category.
              </p>
              {missingHsn.map(([category, amount]) => (
                <CategoryTaxForm
                  key={category}
                  category={category}
                  amount={amount}
                  onFill={(hsn, gst) => {
                    fillTax(category, hsn, gst);
                  }}
                />
              ))}
            </div>
          )}

          <div className="card-elevated divide-y divide-border/40">
            {rows
              .filter((r) => filter === "all" || r.status === filter)
              .map(({ entry, index, status }) => (
                <label key={index} className="flex cursor-pointer items-start gap-3 p-3 text-sm">
                  <input
                    type="checkbox"
                    className="mt-1 h-5 w-5 shrink-0"
                    checked={selected.has(index) && entry.canSubmit}
                    disabled={!entry.canSubmit || status === "sent" || progress !== null}
                    onChange={(e) => {
                      toggle(index, e.target.checked);
                    }}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium text-foreground">
                      {entry.row.product_name || `Row ${index}: no name`}
                    </span>
                    <span className="block text-muted-foreground">
                      {[
                        entry.row.category,
                        entry.row.subcategory,
                        entry.row.pack_size,
                        entry.row.sku,
                      ]
                        .filter(Boolean)
                        .join(", ") || "No category"}
                    </span>
                    {status !== "sent" &&
                      entry.issues.map((issue) => (
                        <span
                          key={issue.code}
                          className={`block ${issue.level === "error" ? "text-destructive" : "text-warning"}`}
                        >
                          {issue.message}
                        </span>
                      ))}
                  </span>
                  <StatusBadge status={status} />
                </label>
              ))}
          </div>

          <div className="sticky bottom-0 mt-4 flex flex-wrap items-center gap-3 border-t border-border bg-background py-4">
            <Button
              onClick={() => void submitSelected()}
              disabled={progress !== null || !toSend.length}
            >
              <Upload className="h-4 w-4 mr-2" aria-hidden />
              {progress
                ? `Sending ${progress.done + 1} of ${progress.total}…`
                : `Send ${toSend.length} for approval`}
            </Button>
            {progress && (
              <span className="text-sm text-muted-foreground">
                Keep this page open until it ends.
              </span>
            )}
          </div>
        </>
      )}
    </>
  );
}
