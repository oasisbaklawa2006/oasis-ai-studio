import { useEffect, useState } from "react";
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

type Props = { value: string | null; onChange: (fitment: CartonFitment | null) => void };

const NUM = (v: string): number => (v.trim() === "" ? Number.NaN : Number(v));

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
      <Input
        id={props.id}
        inputMode="decimal"
        value={Number.isNaN(props.value) ? "" : String(props.value)}
        onChange={(e) => {
          props.onChange(NUM(e.target.value));
        }}
      />
    </div>
  );
}

export function FitmentSelector({ value, onChange }: Props) {
  const [fitments, setFitments] = useState<CartonFitment[]>([]);
  const [status, setStatus] = useState<"loading" | "ok" | "unavailable">("loading");
  const [draft, setDraft] = useState<FitmentDraft | null>(null);
  const [pendingFor, setPendingFor] = useState<string | null>(null);
  const selected = fitments.find((f) => f.id === value) ?? null;

  useEffect(() => {
    let live = true;
    void listActiveFitments().then((r) => {
      if (!live) return;
      if (r.ok) {
        setFitments(r.data);
        setStatus("ok");
      } else setStatus("unavailable");
    });
    return () => {
      live = false;
    };
  }, []);

  if (status === "unavailable") {
    return (
      <p role="status" className="type-meta status-warning rounded p-2">
        Carton fitments are unavailable until Core applies the Product Builder contract.
      </p>
    );
  }

  const propose = async () => {
    if (!draft || !selected) return;
    const v = validateFitmentDraft(draft);
    if (!v.ok) {
      toast.error(v.errors.join(" "));
      return;
    }
    const r = await proposeCartonFitment(draft);
    if (!r.ok) {
      toast.error(r.message);
      return;
    }
    setPendingFor(selected.fitment_code);
    setDraft(null);
    toast.success(
      "New fitment version submitted for approval. This product keeps its current fitment.",
    );
  };

  const set = (patch: Partial<FitmentDraft>) => {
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
        disabled={status === "loading"}
        onChange={(e) => {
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
              <Input
                id="fit-pallet"
                inputMode="numeric"
                value={draft.cartons_per_pallet === null ? "" : String(draft.cartons_per_pallet)}
                onChange={(e) => {
                  set({
                    cartons_per_pallet:
                      e.target.value.trim() === "" ? null : Number(e.target.value),
                  });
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
              disabled={!fitmentChanged(toDraft(selected), draft)}
              onClick={() => void propose()}
            >
              Propose change
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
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
