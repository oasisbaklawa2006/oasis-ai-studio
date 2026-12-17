import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  addTaxonomyOption,
  listActiveTaxonomy,
  type TaxonomyKind,
} from "@/features/productBuilder/contractClient";

type Props = {
  id: string;
  label: string;
  kind: TaxonomyKind;
  value: string;
  onChange: (value: string) => void;
  /** Presets shown before/alongside the governed list (e.g. archetype pack presets). */
  presets?: readonly string[];
};

/**
 * Governed dropdown. "+ Add New" saves the option as `pending_approval` through
 * `add_product_taxonomy_option_v1`; a pending option is never selectable until approved.
 */
export function TaxonomySelect({ id, label, kind, value, onChange, presets = [] }: Props) {
  const [options, setOptions] = useState<string[]>([]);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    void listActiveTaxonomy(kind).then((r) => {
      if (live && r.ok) setOptions(r.data.map((o) => o.value));
    });
    return () => {
      live = false;
    };
  }, [kind]);

  const all = [...new Set([...presets, ...options])];

  const submit = async () => {
    const v = draft.trim();
    if (!v) return;
    setBusy(true);
    const r = await addTaxonomyOption(kind, v);
    setBusy(false);
    if (!r.ok) {
      toast.error(r.message);
      return;
    }
    if (r.data.status === "active") {
      setOptions((prev) => [...prev, v]);
      onChange(v);
      toast.success(`“${v}” added.`);
    } else {
      setPending((prev) => [...prev, v]);
      toast.success(`“${v}” submitted for approval. It can be chosen once approved.`);
    }
    setDraft("");
    setAdding(false);
  };

  return (
    <div className="space-y-1">
      <label htmlFor={id} className="type-meta block">
        {label}
      </label>
      <div className="flex gap-2">
        <select
          id={id}
          className="h-10 flex-1 rounded-md border bg-background px-3 text-sm"
          value={value}
          onChange={(e) => {
            onChange(e.target.value);
          }}
        >
          <option value="">Choose…</option>
          {all.map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => {
            setAdding((a) => !a);
          }}
        >
          + Add New
        </Button>
      </div>
      {adding && (
        <div className="flex gap-2">
          <Input
            aria-label={`New ${label}`}
            value={draft}
            maxLength={120}
            onChange={(e) => {
              setDraft(e.target.value);
            }}
          />
          <Button
            type="button"
            size="sm"
            disabled={busy || !draft.trim()}
            onClick={() => void submit()}
          >
            Submit for approval
          </Button>
        </div>
      )}
      {pending.length > 0 && (
        <p role="status" className="type-caption status-warning inline-block rounded px-2 py-1">
          Pending approval: {pending.join(", ")}
        </p>
      )}
    </div>
  );
}
