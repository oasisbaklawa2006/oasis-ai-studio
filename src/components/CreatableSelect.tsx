import { Check, ChevronsUpDown, Plus } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  findSimilarLabels,
  normalizeLabel,
} from "@/features/productAuthority/classificationSimilarity";
import {
  addCustomOption,
  mergeOptions,
  readCustomOptions,
} from "@/features/productAuthority/customOptionsStore";
import { cn } from "@/lib/utils";

export type CreatableOption = { v: string; label: string };

export type CreatableSelectProps = {
  value: string | null | undefined;
  onChange: (value: string, option?: CreatableOption) => void;
  options: readonly CreatableOption[];
  /**
   * Called when staff confirm "+ Create". Return the stored option (e.g. after inserting into a
   * taxonomy table) or nothing to use the typed label as the value. May throw to show the error.
   */
  onCreate?: (
    label: string,
  ) => Promise<CreatableOption | undefined | null> | CreatableOption | undefined | null;
  placeholder?: string;
  ariaLabel: string;
  /** Whether "+ Create" is offered at all. */
  allowCreate?: boolean;
  /** Text appended to the add prompt, e.g. "Sent for review before it becomes official." */
  addHint?: string;
  className?: string;
  disabled?: boolean;
  id?: string;
  /**
   * Field key for the per-browser custom-options fallback store. Created options are appended to
   * the live list and remembered for future products. Omit for DB-backed taxonomies (the parent
   * updates `options`) and for strict fields (their labels go to pending review instead).
   */
  persistKey?: string;
  /** Shown instead of the list when there are no options yet and nothing is typed. */
  emptyPrompt?: string;
};

/**
 * Searchable governed dropdown with an inline "+ Create". Adding warns when a similar label
 * already exists (exact duplicates are blocked and the existing entry is offered instead).
 */
export function CreatableSelect({
  value,
  onChange,
  options,
  onCreate,
  placeholder = "Select…",
  ariaLabel,
  allowCreate = true,
  addHint,
  className,
  disabled,
  id,
  persistKey,
  emptyPrompt,
}: CreatableSelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [stored, setStored] = useState<CreatableOption[]>(() =>
    persistKey ? readCustomOptions(persistKey) : [],
  );
  const allOptions = useMemo(() => mergeOptions(options, stored), [options, stored]);
  const selected = allOptions.find((o) => o.v === value);
  const q = normalizeLabel(query);
  const filtered = useMemo(
    () => (q ? allOptions.filter((o) => normalizeLabel(o.label).includes(q)) : allOptions),
    [allOptions, q],
  );
  const similar = useMemo(
    () =>
      query.trim()
        ? findSimilarLabels(
            query,
            allOptions.map((o) => o.label),
          )
        : [],
    [query, allOptions],
  );
  const exact = similar.find((s) => s.kind === "exact");
  const canAdd = allowCreate && !!query.trim() && !exact;

  const reset = () => {
    setQuery("");
    setConfirming(false);
    setError(null);
  };

  // A create request only gets to change the selection if nothing else was picked meanwhile.
  const selectionEpoch = useRef(0);
  const inFlight = useRef(false);

  const pick = (o: CreatableOption) => {
    selectionEpoch.current += 1;
    onChange(o.v, o);
    setOpen(false);
    reset();
  };

  const add = async () => {
    const label = query.trim().replace(/\s+/g, " ");
    if (!label || inFlight.current) return;
    inFlight.current = true;
    const epoch = selectionEpoch.current;
    setBusy(true);
    setError(null);
    try {
      const result = await onCreate?.(label);
      if (result === null) {
        // Handled elsewhere (e.g. sent for review): nothing is selected or remembered here.
        setOpen(false);
        reset();
        return;
      }
      const created = result ?? { v: label, label };
      if (persistKey) setStored(addCustomOption(persistKey, created));
      // The option now exists and stays in the list, but it must not replace a choice staff made
      // while the request was running.
      if (epoch === selectionEpoch.current) onChange(created.v, created);
      setOpen(false);
      reset();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not add this option. Please try again.");
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) reset();
        // Other selectors may have added options under the same key since this one mounted.
        else if (persistKey) setStored(readCustomOptions(persistKey));
      }}
    >
      <PopoverTrigger asChild>
        <Button
          id={id}
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          aria-label={ariaLabel}
          disabled={disabled}
          className={cn("h-10 w-full justify-between px-3 font-normal", className)}
        >
          <span className={cn("truncate", !selected && "text-muted-foreground")}>
            {selected?.label ?? (value ? value : placeholder)}
          </span>
          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" aria-hidden="true" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[--radix-popover-trigger-width] min-w-[16rem] p-2" align="start">
        <Input
          autoFocus
          aria-label={`Search ${ariaLabel}`}
          placeholder="Type to search or add…"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setConfirming(false);
            setError(null);
          }}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            e.preventDefault();
            if (exact) {
              const hit = allOptions.find(
                (o) => normalizeLabel(o.label) === normalizeLabel(exact.label),
              );
              if (hit) pick(hit);
            } else if (canAdd && !busy) {
              if (similar.length && !confirming) setConfirming(true);
              else void add();
            }
          }}
        />
        <ul className="mt-2 max-h-56 overflow-auto" aria-label={`${ariaLabel} options`}>
          {filtered.map((o) => (
            <li key={o.v}>
              <button
                type="button"
                data-option-value={o.v}
                className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-muted"
                onClick={() => {
                  pick(o);
                }}
              >
                <Check
                  className={cn("h-4 w-4", o.v === value ? "opacity-100" : "opacity-0")}
                  aria-hidden="true"
                />
                <span className="truncate">{o.label}</span>
              </button>
            </li>
          ))}
          {filtered.length === 0 && !canAdd && (
            <li className="px-2 py-1.5 text-xs text-muted-foreground">
              {!query.trim() && emptyPrompt ? emptyPrompt : "No matches."}
            </li>
          )}
        </ul>

        {exact && (
          <p className="mt-2 rounded border border-warning/40 bg-warning/10 p-2 text-xs">
            “{exact.label}” already exists — pick it from the list instead of adding a duplicate.
          </p>
        )}

        {canAdd && !confirming && (
          <button
            type="button"
            className="mt-2 flex w-full items-center gap-2 rounded border border-primary/40 bg-primary/5 px-2 py-2 text-left text-sm font-medium hover:bg-primary/10"
            disabled={busy}
            onClick={() => {
              if (similar.length) setConfirming(true);
              else void add();
            }}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span className="truncate">+ Create “{query.trim()}”</span>
          </button>
        )}

        {!query.trim() && allowCreate && (
          <p className="mt-2 text-[11px] text-muted-foreground">
            Type above to search or create a new option...
          </p>
        )}

        {canAdd && confirming && (
          <div className="mt-2 space-y-2 rounded border border-warning/40 bg-warning/10 p-2 text-xs">
            <p>
              Similar already exists: {similar.map((s) => `“${s.label}”`).join(", ")}. Create “
              {query.trim()}” anyway?
            </p>
            <div className="flex gap-2">
              <Button type="button" size="sm" disabled={busy} onClick={() => void add()}>
                Create anyway
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => {
                  setConfirming(false);
                }}
              >
                Cancel
              </Button>
            </div>
          </div>
        )}

        {addHint && canAdd && <p className="mt-2 text-[11px] text-muted-foreground">{addHint}</p>}
        {error && (
          <p role="alert" className="mt-2 text-xs text-destructive">
            {error}
          </p>
        )}
      </PopoverContent>
    </Popover>
  );
}
