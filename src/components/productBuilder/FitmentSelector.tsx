import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  type CartonFitment,
  type FitmentDraft,
  fitmentChanged,
  toDraft,
  validateFitmentDraft,
} from "@/features/productBuilder/cartonFitment";
import { listActiveFitments, proposeCartonFitment } from "@/features/productBuilder/contractClient";
import { DecimalInput } from "./DecimalInput";

type Props = { value: string | null; onChange: (fitment: CartonFitment | null) => void };

type LoadState =
  | { kind: "loading" }
  | { kind: "ok" }
  | { kind: "unavailable" }
  | { kind: "failed"; message: string };

function NumberField(props: {
  id: string;
  label: string;
  value: number;
  onChange: (v: number) => void;
}) {
  return (
    <div className="type-caption">
      <label htmlFor={props.id} className="block">
        {props.label}
      </label>
      <DecimalInput
        id={props.id}
        label={props.label}
        value={Number.isNaN(props.value) ? null : props.value}
        onValue={(v) => {
          props.onChange(v === null ? Number.NaN : v);
        }}
      />
    </div>
  );
}

export function FitmentSelector({ value, onChange }: Props) {
  const [fitments, setFitments] = useState<CartonFitment[]>([]);
  const [load, setLoad] = useState<LoadState>({ kind: "loading" });
  const [draft, setDraft] = useState<FitmentDraft | null>(null);
  const [pendingFor, setPendingFor] = useState<string | null>(null);
  const [proposing, setProposing] = useState(false);
  // Bumped whenever the operator switches fitment or edits a different draft.
  const generation = useRef(0);
  const selected = fitments.find((f) => f.id === value) ?? null;

  const reload = useCallback(() => {
    setLoad({ kind: "loading" });
    void listActiveFitments().then((r) => {
      if (r.ok) {
        setFitments(r.data);
        setLoad({ kind: "ok" });
      } else if (r.code === "unavailable") setLoad({ kind: "unavailable" });
      else setLoad({ kind: "failed", message: r.message });
    });
  }, []);

  useEffect(() => {
    reload();
  }, [reload]);

  if (load.kind === "unavailable") {
    return (
      <p role="status" className="type-meta status-warning rounded p-2">
        Carton fitments are unavailable until Core applies the Product Builder contract.
      </p>
    );
  }
  if (load.kind === "failed") {
    return (
      <div role="alert" className="type-meta status-error flex items-center gap-3 rounded p-2">
        <span>Could not load carton fitments: {load.message}</span>
        <Button type="button" variant="outline" size="sm" onClick={reload}>
          Retry
        </Button>
      </div>
    );
  }

  const propose = async () => {
    if (!draft || !selected || proposing) return;
    const v = validateFitmentDraft(draft);
    if (!v.ok) {
      toast.error(v.errors.join(" "));
      return;
    }
    const mine = ++generation.current;
    setProposing(true);
    try {
      const r = await proposeCartonFitment(draft);
      if (!r.ok) {
        toast.error(r.message);
        return;
      }
      setPendingFor(selected.fitment_code);
      // Clear only if the operator has not moved on to another draft meanwhile.
      if (generation.current === mine) setDraft(null);
      toast.success(
        "New fitment version submitted for approval. This product keeps its current fitment.",
      );
    } finally {
      setProposing(false);
    }
  };

  const set = (patch: Partial<FitmentDraft>) => {
    generation.current += 1;
    setDraft((d) => (d ? { ...d, ...patch } : d));
  };

  return (
    <div className="space-y-2">
      <label htmlFor="carton-fitment" className="type-meta block">
        Carton fitment
      </label>
      <select
        id="carton-fitment"
        className="h-10 w-full rounded-md border bg-background px-3 text-sm"
        value={value ?? ""}
        disabled={load.kind === "loading"}
        onChange={(e) => {
          generation.current += 1;
          setDraft(null);
          onChange(fitments.find((f) => f.id === e.target.value) ?? null);
        }}
      >
        <option value="">Choose a fitment…</option>
        {fitments.map((f) => (
          <option key={f.id} value={f.id}>
            {f.label} · {f.fitment_code} v{f.version}
          </option>
        ))}
      </select>
      {selected && !draft && (
        <dl className="type-meta grid grid-cols-2 gap-x-6 gap-y-1 sm:grid-cols-4 tabular-nums">
          <div>
            <dt className="text-muted-foreground">Dimensions (cm)</dt>
            <dd>
              {selected.length_cm} × {selected.width_cm} × {selected.height_cm}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Empty carton (kg)</dt>
            <dd>{selected.empty_carton_weight_kg}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Cartons / pallet</dt>
            <dd>{selected.cartons_per_pallet ?? "—"}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Pack code</dt>
            <dd>{selected.pack_code}</dd>
          </div>
        </dl>
      )}
      {selected && !draft && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => {
            generation.current += 1;
            setDraft(toDraft(selected));
          }}
        >
          Edit (creates a pending version)
        </Button>
      )}
      {selected && draft && (
        <div className="space-y-2 rounded-md border p-3">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <NumberField
              id="fit-length"
              label="length cm"
              value={draft.length_cm}
              onChange={(v) => {
                set({ length_cm: v });
              }}
            />
            <NumberField
              id="fit-width"
              label="width cm"
              value={draft.width_cm}
              onChange={(v) => {
                set({ width_cm: v });
              }}
            />
            <NumberField
              id="fit-height"
              label="height cm"
              value={draft.height_cm}
              onChange={(v) => {
                set({ height_cm: v });
              }}
            />
            <NumberField
              id="fit-empty"
              label="empty carton weight kg"
              value={draft.empty_carton_weight_kg}
              onChange={(v) => {
                set({ empty_carton_weight_kg: v });
              }}
            />
            <div className="type-caption">
              <label htmlFor="fit-pallet" className="block">
                cartons per pallet
              </label>
              <DecimalInput
                id="fit-pallet"
                label="cartons per pallet"
                value={draft.cartons_per_pallet}
                onValue={(v) => {
                  set({ cartons_per_pallet: v });
                }}
              />
            </div>
            <div className="type-caption">
              <label htmlFor="fit-pack-code" className="block">
                pack code
              </label>
              <Input
                id="fit-pack-code"
                value={draft.pack_code}
                onChange={(e) => {
                  set({ pack_code: e.target.value.toUpperCase() });
                }}
              />
            </div>
          </div>
          <p className="type-caption text-muted-foreground">
            Saving proposes a new version for approval. The current fitment and every product pinned
            to it stay unchanged until an administrator approves it.
          </p>
          <div className="flex gap-2">
            <Button
              type="button"
              size="sm"
              disabled={proposing || !fitmentChanged(toDraft(selected), draft)}
              onClick={() => {
                void propose();
              }}
            >
              {proposing ? "Submitting…" : "Propose change"}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={proposing}
              onClick={() => {
                generation.current += 1;
                setDraft(null);
              }}
            >
              Cancel
            </Button>
          </div>
        </div>
      )}
      {pendingFor && (
        <p role="status" className="type-caption status-warning inline-block rounded px-2 py-1">
          Pending approval: a new version of {pendingFor}
        </p>
      )}
    </div>
  );
}
