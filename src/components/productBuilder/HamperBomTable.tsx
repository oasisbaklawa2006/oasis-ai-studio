import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  type BillingMode,
  type BomComponent,
  hamperWarningCopy,
  previewHamperBilling,
} from "@/features/productBuilder/hamperGst";
import { supabase } from "@/integrations/supabase/client";
import { DecimalInput } from "./DecimalInput";

type Props = {
  components: BomComponent[];
  onChange: (updater: (prev: BomComponent[]) => BomComponent[]) => void;
  billingMode: BillingMode;
  onBillingModeChange: (m: BillingMode) => void;
};

type SkuRow = { id: string; sku: string; gst_rate: number | null; hsn_code: string | null };

async function lookupSku(sku: string): Promise<SkuRow | null> {
  const { data } = await (
    supabase as unknown as {
      from: (t: string) => {
        select: (c: string) => {
          eq: (
            k: string,
            v: string,
          ) => {
            limit: (n: number) => PromiseLike<{ data: SkuRow[] | null }>;
          };
        };
      };
    }
  )
    .from("products")
    .select("id,sku,gst_rate,hsn_code")
    .eq("sku", sku)
    .limit(1);
  return data?.[0] ?? null;
}

const EXPORT_FLAGS = [
  { v: "standard", label: "Standard" },
  { v: "live_plant", label: "Live plant" },
  { v: "artificial_faux", label: "Artificial / faux" },
] as const;

let seq = 0;
const blank = (): BomComponent => ({
  key: `bom-${++seq}`,
  childSku: "",
  qty: 1,
  cost: null,
  componentMrp: null,
  isPrimaryFoodPack: false,
  mustBePremade: false,
  exportFlag: "standard",
  gstOverride: null,
  childGstRate: null,
  hsn: null,
});

/** Level 2 nested BOM with the Core-contract component columns and an Option B GST summary. */
export function HamperBomTable({ components, onChange, billingMode, onBillingModeChange }: Props) {
  const [linkMsg, setLinkMsg] = useState<Record<string, string>>({});
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const patch = (key: string, p: Partial<BomComponent>) => {
    onChange((prev) => prev.map((c) => (c.key === key ? { ...c, ...p } : c)));
  };
  const remove = (key: string) => {
    onChange((prev) => prev.filter((c) => c.key !== key));
  };
  const preview = previewHamperBilling(components, billingMode);

  const link = async (c: BomComponent) => {
    const requested = c.childSku.trim();
    const row = await lookupSku(requested);
    if (!mounted.current) return;
    if (!row) {
      setLinkMsg((m) => ({ ...m, [c.key]: "No product with this SKU." }));
      return;
    }
    setLinkMsg((m) => ({ ...m, [c.key]: "Linked." }));
    // Merge into the latest rows, and only if the row still holds the SKU that was looked up.
    onChange((prev) =>
      prev.map((x) =>
        x.key === c.key && x.childSku.trim() === requested
          ? { ...x, childSku: row.sku, childGstRate: row.gst_rate, hsn: row.hsn_code }
          : x,
      ),
    );
  };

  return (
    <div className="space-y-3">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[820px] text-left type-meta">
          <thead className="type-eyebrow text-muted-foreground">
            <tr>
              <th className="p-2">Thumbnail</th>
              <th className="p-2">Linked child SKU</th>
              <th className="p-2">Cost</th>
              <th className="p-2">Component MRP</th>
              <th className="p-2">Qty</th>
              <th className="p-2">Primary food pack (5%)</th>
              <th className="p-2">Must be pre-made</th>
              <th className="p-2">Export flag</th>
              <th className="p-2">
                <span className="sr-only">Remove</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {components.map((c) => (
              <tr key={c.key} className="border-t align-top">
                <td className="p-2">
                  <div
                    aria-hidden="true"
                    className="flex h-10 w-10 items-center justify-center rounded border bg-muted type-caption"
                  >
                    {c.childSku.slice(0, 2).toUpperCase() || "—"}
                  </div>
                </td>
                <td className="p-2">
                  <div className="flex gap-1">
                    <Input
                      aria-label="Child SKU"
                      value={c.childSku}
                      onChange={(e) => {
                        patch(c.key, { childSku: e.target.value, childGstRate: null, hsn: null });
                      }}
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={!c.childSku.trim()}
                      onClick={() => void link(c)}
                    >
                      Link
                    </Button>
                  </div>
                  {linkMsg[c.key] && (
                    <p role="status" className="type-caption text-muted-foreground">
                      {linkMsg[c.key]}
                    </p>
                  )}
                  <p className="type-caption tabular-nums text-muted-foreground">
                    GST {c.gstOverride ?? (c.isPrimaryFoodPack ? 5 : c.childGstRate) ?? "unknown"}
                  </p>
                </td>
                <td className="p-2">
                  <DecimalInput
                    label="Cost"
                    className="w-24 tabular-nums"
                    value={c.cost}
                    onValue={(v) => {
                      patch(c.key, { cost: v !== null && Number.isFinite(v) ? v : null });
                    }}
                  />
                </td>
                <td className="p-2">
                  <DecimalInput
                    label="Component MRP"
                    className="w-24 tabular-nums"
                    value={c.componentMrp}
                    onValue={(v) => {
                      patch(c.key, { componentMrp: v !== null && Number.isFinite(v) ? v : null });
                    }}
                  />
                </td>
                <td className="p-2">
                  <DecimalInput
                    label="Quantity"
                    className="w-20 tabular-nums"
                    value={c.qty}
                    onValue={(v) => {
                      patch(c.key, { qty: v !== null && Number.isFinite(v) ? v : 0 });
                    }}
                  />
                </td>
                <td className="p-2">
                  <input
                    type="checkbox"
                    aria-label="Primary food pack"
                    checked={c.isPrimaryFoodPack}
                    onChange={(e) => {
                      patch(c.key, { isPrimaryFoodPack: e.target.checked });
                    }}
                  />
                </td>
                <td className="p-2">
                  <input
                    type="checkbox"
                    aria-label="Must be pre-made"
                    checked={c.mustBePremade}
                    onChange={(e) => {
                      patch(c.key, { mustBePremade: e.target.checked });
                    }}
                  />
                </td>
                <td className="p-2">
                  <select
                    aria-label="Export flag"
                    className="h-9 rounded-md border bg-background px-2"
                    value={c.exportFlag}
                    onChange={(e) => {
                      patch(c.key, { exportFlag: e.target.value as BomComponent["exportFlag"] });
                    }}
                  >
                    {EXPORT_FLAGS.map((f) => (
                      <option key={f.v} value={f.v}>
                        {f.label}
                      </option>
                    ))}
                  </select>
                </td>
                <td className="p-2">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    aria-label={`Remove component ${c.childSku || "(blank)"}`}
                    onClick={() => {
                      remove(c.key);
                    }}
                  >
                    Remove
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => {
          onChange((prev) => [...prev, blank()]);
        }}
      >
        + Add component
      </Button>

      <fieldset className="space-y-2 rounded-md border p-3">
        <legend className="type-eyebrow px-1 text-muted-foreground">GST bucket summary</legend>
        <div className="flex flex-wrap gap-4 type-meta">
          {(
            [
              ["itemized_by_gst", "Itemised by GST (5% food + primary food pack vs 18% outer box)"],
              ["combined_single_line", "Combined single line"],
            ] as const
          ).map(([v, label]) => (
            <label key={v} className="flex items-center gap-2">
              <input
                type="radio"
                name="hamper-billing"
                checked={billingMode === v}
                onChange={() => {
                  onBillingModeChange(v);
                }}
              />
              {label}
            </label>
          ))}
        </div>
        <ul className="type-meta tabular-nums">
          {preview.buckets.map((b) => (
            <li key={`${b.rate}-${b.hsn}`}>
              {b.rate === null ? "Rate unknown" : `${b.rate}%`}
              {b.hsn ? ` · HSN ${b.hsn}` : ""} · {b.components} component
              {b.components === 1 ? "" : "s"}
            </li>
          ))}
          {preview.buckets.length === 0 && (
            <li className="text-muted-foreground">Add components to see the GST summary.</li>
          )}
        </ul>
        <div role="status" aria-live="polite" className="space-y-1">
          {preview.warnings.map((w) => (
            <p key={w} className="type-meta status-warning rounded px-2 py-1" data-warning={w}>
              {w === "COMBINED_SINGLE_LINE_APPLIES_HIGHEST_GST" && preview.combinedRate !== null
                ? `Combined single line bills the whole hamper at ${preview.combinedRate}%, the highest component rate.`
                : hamperWarningCopy(w)}
            </p>
          ))}
        </div>
      </fieldset>
    </div>
  );
}
