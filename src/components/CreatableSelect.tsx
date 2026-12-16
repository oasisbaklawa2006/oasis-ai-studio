import { Check, ChevronsUpDown, Plus } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  findSimilarLabels,
  normalizeLabel,
} from "@/features/productAuthority/classificationSimilarity";
import { cn } from "@/lib/utils";

export type CreatableOption = { v: string; label: string };

export type CreatableSelectProps = {
  value: string | null | undefined;
  onChange: (value: string, option?: CreatableOption) => void;
  options: readonly CreatableOption[];
  /**
   * Called when staff confirm "+ Add New". Return the stored option (e.g. after inserting into a
   * taxonomy table) or nothing to use the typed label as the value. May throw to show the error.
   */
  onCreate?: (
    label: string,
  ) => Promise<CreatableOption | undefined | void> | CreatableOption | undefined | void;
  placeholder?: string;
  ariaLabel: string;
  /** Whether "+ Add New" is offered at all. */
  allowCreate?: boolean;
  /** Text appended to the add prompt, e.g. "Sent for review before it becomes official." */
  addHint?: string;
  className?: string;
  disabled?: boolean;
  id?: string;
};

/**
 * Searchable governed dropdown with an inline "+ Add New". Adding warns when a similar label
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
}: CreatableSelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selected = options.find((o) => o.v === value);
  const q = normalizeLabel(query);
  const filtered = useMemo(
    () => (q ? options.filter((o) => normalizeLabel(o.label).includes(q)) : options),
    [options, q],
  );
  const similar = useMemo(
    () =>
      query.trim()
        ? findSimilarLabels(
            query,
            options.map((o) => o.label),
          )
        : [],
    [query, options],
  );
  const exact = similar.find((s) => s.kind === "exact");
  const canAdd = allowCreate && !!query.trim() && !exact;

  const reset = () => {
    setQuery("");
    setConfirming(false);
    setError(null);
  };

  const pick = (o: CreatableOption) => {
    onChange(o.v, o);
    setOpen(false);
    reset();
  };

  const add = async () => {
    const label = query.trim().replace(/\s+/g, " ");
    if (!label) return;
    setBusy(true);
    setError(null);
    try {
      const created = (await onCreate?.(label)) ?? { v: label, label };
      onChange(created.v, created);
      setOpen(false);
      reset();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not add this option. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) reset();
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
        />
        <ul className="mt-2 max-h-56 overflow-auto" aria-label={`${ariaLabel} options`}>
          {filtered.map((o) => (
            <li key={o.v}>
              <button
                type="button"
                className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-muted"
                onClick={() => pick(o)}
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
            <li className="px-2 py-1.5 text-xs text-muted-foreground">No matches.</li>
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
            className="mt-2 flex w-full items-center gap-2 rounded border border-dashed px-2 py-1.5 text-left text-sm hover:bg-muted"
            onClick={() => (similar.length ? setConfirming(true) : void add())}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span className="truncate">+ Add New “{query.trim()}”</span>
          </button>
        )}

        {canAdd && confirming && (
          <div className="mt-2 space-y-2 rounded border border-warning/40 bg-warning/10 p-2 text-xs">
            <p>
              Similar already exists: {similar.map((s) => `“${s.label}”`).join(", ")}. Add “
              {query.trim()}” anyway?
            </p>
            <div className="flex gap-2">
              <Button type="button" size="sm" disabled={busy} onClick={() => void add()}>
                Add anyway
              </Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => setConfirming(false)}>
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
