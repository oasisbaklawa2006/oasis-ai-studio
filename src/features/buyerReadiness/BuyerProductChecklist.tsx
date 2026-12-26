import { ImageOff, Loader2, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import type { BuyerChecklistItem, BuyerChecklistStatus, BuyerNeedKey } from "./buyerChecklist";
import { hideFromBuyers, loadBuyerChecklist, showToBuyers } from "./buyerChecklistStore";

const STATUS: Record<BuyerChecklistStatus, { label: string; chip: string; className: string }> = {
  live_problem: {
    label: "Buyers see it but cannot order",
    chip: "Cannot be ordered",
    className: "bg-destructive/10 text-destructive border-destructive/30",
  },
  ready: {
    label: "Finished, not shown yet",
    chip: "Ready to show",
    className: "bg-success/10 text-success border-success/40",
  },
  missing: {
    label: "Something missing",
    chip: "Something missing",
    className: "bg-warning/10 text-warning border-warning/40",
  },
  hidden: {
    label: "Hidden",
    chip: "Hidden",
    className: "bg-secondary text-muted-foreground border-border",
  },
  live: {
    label: "Buyers can order",
    chip: "On sale",
    className: "bg-success/10 text-success border-success/40",
  },
};
const STATUS_CARDS = Object.entries(STATUS) as [BuyerChecklistStatus, { label: string }][];

const NEED_FILTERS: Array<{ key: BuyerNeedKey; label: string }> = [
  { key: "photo", label: "Photo" },
  { key: "price", label: "Buyer price" },
  { key: "gst", label: "GST rate" },
  { key: "other", label: "Other details" },
];

const PAGE = 50;
const plural = (count: number) => `${count} product${count === 1 ? "" : "s"}`;
const message = (error: unknown) =>
  error instanceof Error ? error.message : "Something went wrong. Try again.";

export function BuyerProductChecklist() {
  const [items, setItems] = useState<BuyerChecklistItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState<BuyerChecklistStatus | null>(null);
  const [need, setNeed] = useState<BuyerNeedKey | null>(null);
  const [search, setSearch] = useState("");
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [limit, setLimit] = useState(PAGE);
  const [confirming, setConfirming] = useState<string[] | null>(null);
  const [saving, setSaving] = useState(false);
  const request = useRef(0);

  const load = useCallback(async () => {
    const current = ++request.current;
    setLoading(true);
    try {
      const next = await loadBuyerChecklist();
      if (current !== request.current) return;
      setItems(next);
      setError(null);
    } catch (loadError) {
      if (current === request.current) setError(message(loadError));
    } finally {
      if (current === request.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    return () => {
      request.current += 1;
    };
  }, [load]);

  const count = (key: BuyerChecklistStatus) =>
    (items ?? []).filter((item) => item.status === key).length;

  const visible = useMemo(() => {
    const words = search.trim().toLowerCase();
    return (items ?? []).filter(
      (item) =>
        (!status || item.status === status) &&
        (!need || item.needs.some((entry) => entry.key === need)) &&
        (!words || `${item.name} ${item.sku} ${item.category}`.toLowerCase().includes(words)),
    );
  }, [items, status, need, search]);

  // Hidden products were taken off on purpose, so only finished ones can be ticked in bulk.
  const readyVisible = visible.filter((item) => item.status === "ready");
  const pickedReady = readyVisible.filter((item) => picked.has(item.id));
  const byId = new Map((items ?? []).map((item) => [item.id, item]));

  const toggle = (id: string, on: boolean) => {
    setPicked((previous) => {
      const next = new Set(previous);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  };

  const run = async (action: () => Promise<void>) => {
    setSaving(true);
    try {
      await action();
    } catch (saveError) {
      toast.error(message(saveError));
    } finally {
      setSaving(false);
      setConfirming(null);
      await load();
    }
  };

  const show = (ids: string[]) =>
    run(async () => {
      const result = await showToBuyers(ids);
      setPicked(new Set());
      if (result.shown > 0) toast.success(`${plural(result.shown)} now shown to buyers.`);
      if (result.skipped > 0) {
        toast.warning(
          `${plural(result.skipped)} not shown, because something changed or is missing.`,
        );
      }
    });

  const hide = (item: BuyerChecklistItem) =>
    run(async () => {
      await hideFromBuyers(item.id);
      toast.success(`${item.name} is hidden from buyers.`);
    });

  const choose = (next: BuyerChecklistStatus | null) => {
    setStatus(next);
    setNeed(null);
    setLimit(PAGE);
  };

  if (error && !items) {
    return (
      <div className="card-elevated p-6 text-sm" role="alert">
        <p className="font-medium">The product list could not be loaded.</p>
        <p className="mt-1 text-muted-foreground">{error}</p>
        <Button className="mt-4" variant="outline" onClick={() => void load()}>
          Try again
        </Button>
      </div>
    );
  }

  if (!items) {
    return (
      <div className="card-elevated p-6 text-sm text-muted-foreground">Checking products…</div>
    );
  }

  return (
    <section aria-label="Products for buyers">
      {error && (
        <p className="mb-4 text-sm text-destructive" role="alert">
          This list may be out of date: {error}
        </p>
      )}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        {STATUS_CARDS.map(([key, { label }]) => (
          <button
            key={key}
            type="button"
            aria-pressed={status === key}
            onClick={() => {
              choose(status === key ? null : key);
            }}
            className={`rounded-xl border p-4 text-left transition-colors ${
              status === key ? "border-primary bg-secondary" : "bg-card hover:bg-secondary/60"
            }`}
          >
            <span className="block font-display text-3xl text-primary">{count(key)}</span>
            <span className="mt-1 block text-xs text-muted-foreground">{label}</span>
          </button>
        ))}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Input
          className="w-full sm:w-64"
          placeholder="Search name or code"
          aria-label="Search products"
          value={search}
          onChange={(event) => {
            setSearch(event.target.value);
            setLimit(PAGE);
          }}
        />
        <span className="text-xs text-muted-foreground">Missing:</span>
        {NEED_FILTERS.map(({ key, label }) => (
          <Button
            key={key}
            size="sm"
            variant={need === key ? "default" : "outline"}
            aria-pressed={need === key}
            onClick={() => {
              setNeed(need === key ? null : key);
              setLimit(PAGE);
            }}
          >
            {label} ({items.filter((item) => item.needs.some((entry) => entry.key === key)).length})
          </Button>
        ))}
        <Button
          size="sm"
          variant="ghost"
          className="ml-auto"
          onClick={() => void load()}
          disabled={loading || saving}
        >
          <RefreshCw className={`mr-2 h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </Button>
      </div>

      {readyVisible.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-success/40 bg-success/10 p-3 text-sm">
          <label htmlFor="tick-all-ready" className="flex items-center gap-2">
            <Checkbox
              id="tick-all-ready"
              checked={pickedReady.length === readyVisible.length}
              onCheckedChange={(on) => {
                setPicked(on === true ? new Set(readyVisible.map((item) => item.id)) : new Set());
              }}
            />
            Tick all {readyVisible.length} finished
          </label>
          <Button
            size="sm"
            className="ml-auto"
            disabled={pickedReady.length === 0 || saving}
            onClick={() => {
              setConfirming(pickedReady.map((item) => item.id));
            }}
          >
            Show {pickedReady.length || ""} to buyers
          </Button>
        </div>
      )}

      {visible.length === 0 ? (
        <p className="mt-6 text-sm text-muted-foreground">No products match.</p>
      ) : (
        <ul className="mt-4 divide-y rounded-xl border bg-card">
          {visible.slice(0, limit).map((item) => (
            <li key={item.id} className="flex flex-wrap items-center gap-3 p-3 sm:flex-nowrap">
              {item.status === "ready" && (
                <Checkbox
                  aria-label={`Tick ${item.name}`}
                  checked={picked.has(item.id)}
                  onCheckedChange={(on) => {
                    toggle(item.id, on === true);
                  }}
                />
              )}
              {item.photoUrl ? (
                <img
                  src={item.photoUrl}
                  alt=""
                  loading="lazy"
                  className="h-12 w-12 shrink-0 rounded-lg object-cover"
                />
              ) : (
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-secondary text-muted-foreground">
                  <ImageOff className="h-5 w-5" aria-hidden />
                </span>
              )}
              <div className="min-w-0 flex-1">
                <Link
                  to={`/products/${item.id}`}
                  className="font-medium text-primary hover:underline"
                >
                  {item.name}
                </Link>
                <div className="break-all text-xs text-muted-foreground">
                  {item.sku || "No product code"}
                </div>
                {item.needs.length > 0 && (
                  <div className="mt-1 text-sm">
                    <span className="text-muted-foreground">Needs: </span>
                    {item.needs.map((entry) => entry.label).join(" · ")}
                  </div>
                )}
              </div>
              <div className="flex w-full items-center justify-between gap-2 sm:w-auto">
                <span
                  className={`whitespace-nowrap rounded-full border px-2 py-1 text-xs ${STATUS[item.status].className}`}
                >
                  {STATUS[item.status].chip}
                </span>
                {(item.status === "live" || item.status === "live_problem") && (
                  <Button size="sm" variant="outline" disabled={saving} onClick={() => hide(item)}>
                    Hide
                  </Button>
                )}
                {(item.status === "ready" || item.status === "hidden") && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={saving}
                    onClick={() => {
                      setConfirming([item.id]);
                    }}
                  >
                    Show
                  </Button>
                )}
                {item.status === "missing" && (
                  <Button size="sm" variant="outline" asChild>
                    <Link to={`/products/${item.id}`}>Open</Link>
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {visible.length > limit && (
        <Button
          className="mt-4"
          variant="outline"
          onClick={() => {
            setLimit(limit + PAGE);
          }}
        >
          Show more ({visible.length - limit} left)
        </Button>
      )}

      <AlertDialog
        open={confirming !== null}
        onOpenChange={(open) => {
          if (!open && !saving) setConfirming(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Show {plural(confirming?.length ?? 0)} to buyers?</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div>
                <p>Buyers can see and order them in the app straight away.</p>
                <ul className="mt-3 max-h-48 list-disc overflow-y-auto pl-5 text-left">
                  {(confirming ?? []).map((id) => (
                    <li key={id}>{byId.get(id)?.name}</li>
                  ))}
                </ul>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={saving}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={saving}
              onClick={(event) => {
                event.preventDefault();
                void show(confirming ?? []);
              }}
            >
              {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Show to buyers
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
