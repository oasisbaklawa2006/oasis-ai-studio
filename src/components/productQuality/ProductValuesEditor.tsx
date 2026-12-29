import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { draftDescription } from "@/features/productQuality/descriptionAssist";
import {
  normalizeBulkQualityUpdate,
  type ProductQualityQueueRow,
} from "@/features/productQuality/productQualityQueue";
import {
  changeDescription,
  changeHsn,
  changeWeight,
  MOQ_CHANNELS,
  MOQ_UNITS,
  moqChangeError,
  priceChangeError,
  proposeMoq,
  proposePrice,
  type Rule,
  ruleFor,
  shownWeight,
  storedValue,
  WEIGHT_FIELDS,
  weightEditError,
} from "@/features/productQuality/qualityEdits";
import {
  defaultPriceUnit,
  type PendingPrice,
  PRICE_CHANNEL_OPTIONS,
  PRICE_UNITS,
  pendingPriceLabel,
  renameProduct,
  writeTaxField,
} from "@/features/productQuality/qualityFixes";
import { useAiUsePermission } from "@/features/studioAccess/useAiUsePermission";

const DESCRIPTIONS = [
  { column: "description", label: "Description" },
  { column: "short_description", label: "Short description" },
] as const;

const SELECT = "h-9 rounded-md border bg-background px-2 text-sm";

/** What was typed, beside the product as it was when typing started. */
type Edit = { value: string; row: ProductQualityQueueRow };

const shown = (rule: Rule | null, column: string): string =>
  rule ? String(storedValue(rule, column) ?? "") : "";

/** Every editable value of one product. Only what was changed is saved. */
export function ProductValuesEditor({
  row,
  pending,
  canWrite,
  canPrice,
  canMoq,
  onSaved,
}: {
  row: ProductQualityQueueRow;
  pending: PendingPrice[];
  canWrite: boolean;
  canPrice: boolean;
  canMoq: boolean;
  onSaved: () => Promise<void> | void;
}) {
  const [edits, setEdits] = useState<Map<string, Edit>>(new Map());
  const [channel, setChannel] = useState("b2b");
  const [moqChannel, setMoqChannel] = useState("b2b");
  const [saving, setSaving] = useState(false);
  const [problems, setProblems] = useState<string[]>([]);
  const [done, setDone] = useState("");
  const [drafting, setDrafting] = useState(false);
  const canDraft = useAiUsePermission() === true;

  const value = (key: string, current: string) => edits.get(key)?.value ?? current;
  const type = (key: string, next: string) => {
    setEdits((prev) => new Map(prev).set(key, { value: next, row: prev.get(key)?.row ?? row }));
    setDone("");
  };
  const drop = (keys: string[]) => {
    setEdits((prev) => new Map([...prev].filter(([key]) => !keys.includes(key))));
  };
  const keysOf = (prefix: string) => [...edits.keys()].filter((key) => key.startsWith(prefix));

  const priceRule = ruleFor(row.priceRules, "price_channel", channel);
  const priceNow = {
    amount: shown(priceRule, "calculated_price") || shown(priceRule, "base_price"),
    uom: shown(priceRule, "uom") || defaultPriceUnit(row, channel),
    gst: shown(priceRule, "gst_rate") || String(row.gstRate ?? ""),
    inclusive: (
      (priceRule?.tax_inclusive as boolean | null | undefined) ??
      PRICE_CHANNEL_OPTIONS.find((o) => o.value === channel)?.taxInclusive ??
      false
    ).toString(),
  };
  const price = {
    channel,
    amount: value("price.amount", priceNow.amount),
    uom: value("price.uom", priceNow.uom),
    gstRate: value("price.gst", priceNow.gst),
    taxInclusive: value("price.inclusive", priceNow.inclusive) === "true",
  };
  const priceWaiting = pending.some((p) => p.channel === channel);

  const moqRule = ruleFor(row.moqRules, "channel", moqChannel);
  const moq = {
    channel: moqChannel,
    quantity: value("moq.quantity", shown(moqRule, "moq_value")),
    uom: value("moq.uom", shown(moqRule, "moq_uom")),
    step: value("moq.step", shown(moqRule, "increment_value")),
    cartonQty: value("moq.carton", shown(moqRule, "min_carton_qty")),
  };

  const changed = (key: string, current: string) => {
    const edit = edits.get(key);
    return edit && edit.value.trim() !== current.trim() ? edit : undefined;
  };
  const name = changed("name", row.productName);
  const hsn = changed("hsn", row.hsnCode ?? "");
  const gst = changed("gst", String(row.gstRate ?? ""));
  const weights = WEIGHT_FIELDS.flatMap((field) => {
    const edit = changed(`weight.${field.key}`, shownWeight(row, field.key));
    return edit ? [{ field, edit }] : [];
  });
  const priceEdit = keysOf("price.").length > 0 ? edits.get(keysOf("price.")[0]) : undefined;
  const moqEdit = keysOf("moq.").length > 0 ? edits.get(keysOf("moq.")[0]) : undefined;
  const descriptions = DESCRIPTIONS.flatMap((field) => {
    const edit = changed(field.column, String(storedValue(row.stored, field.column) ?? ""));
    return edit ? [{ field, edit }] : [];
  });
  const nothingChanged =
    !name && !hsn && !gst && !weights.length && !descriptions.length && !priceEdit && !moqEdit;

  const writeWithAi = async () => {
    setDrafting(true);
    setProblems([]);
    const result = await draftDescription(row);
    if (result.ok) {
      type("description", result.description);
      type("short_description", result.shortDescription);
    } else setProblems([result.reason]);
    setDrafting(false);
  };

  const taxError = (field: "hsn_code" | "gst_rate", typed: string) => {
    const result = normalizeBulkQualityUpdate({
      productIds: [row.productId],
      field,
      value: typed,
    });
    return result.ok ? null : result.error;
  };

  const save = async () => {
    setDone("");
    // Check everything first, so a typing mistake saves nothing.
    const invalid = [
      name && !name.value.trim() ? "Name cannot be empty." : null,
      hsn ? taxError("hsn_code", hsn.value) : null,
      gst ? taxError("gst_rate", gst.value) : null,
      ...weights.map((w) => weightEditError(w.field.key, w.edit.value)),
      priceEdit ? priceChangeError(price) : null,
      moqEdit ? moqChangeError(moq) : null,
    ].filter((message): message is string => !!message);
    setProblems(invalid);
    if (invalid.length) return;

    setSaving(true);
    const failed: string[] = [];
    const saved: string[] = [];
    // What saved goes back to showing the stored value; what failed stays typed.
    const run = async (label: string, keys: string[], write: () => Promise<string | null>) => {
      try {
        const reason = await write();
        if (reason) failed.push(`${label}: ${reason}`);
        else {
          saved.push(label);
          drop(keys);
        }
      } catch (e) {
        failed.push(`${label}: ${e instanceof Error ? e.message : "Could not save."}`);
      }
    };
    for (const { field, edit } of descriptions) {
      await run(field.label, [field.column], () =>
        changeDescription(row.productId, edit.row.stored, field.column, edit.value),
      );
    }
    for (const { field, edit } of weights) {
      await run(field.label, [`weight.${field.key}`], () =>
        changeWeight(row.productId, edit.row.stored, field.key, edit.value),
      );
    }
    if (hsn) {
      await run("HSN", ["hsn"], () => changeHsn(row.productId, hsn.row.stored, hsn.value.trim()));
    }
    if (gst) {
      await run("GST", ["gst"], () =>
        writeTaxField("gst_rate", {
          productId: row.productId,
          from: gst.row.gstRate,
          to: String(Number(gst.value)),
          storedGst: gst.row.storedGst,
        }),
      );
    }
    if (priceEdit) {
      await run("Price sent for approval", keysOf("price."), () =>
        proposePrice(
          row.productId,
          ruleFor(priceEdit.row.priceRules, "price_channel", channel),
          price,
        ),
      );
    }
    if (moqEdit) {
      await run("MOQ sent for approval", keysOf("moq."), () =>
        proposeMoq(row.productId, ruleFor(moqEdit.row.moqRules, "channel", moqChannel), moq),
      );
    }
    // Last, because the other writes do not depend on the name.
    if (name) await run("Name", ["name"], () => renameProduct(name.row, name.value));
    setProblems(failed);
    setDone(saved.length ? `Saved: ${saved.join(" · ")}` : "");
    if (failed.length) toast.error(`${row.productName}: ${failed.join(" · ")}`);
    if (saved.length) await onSaved();
    setSaving(false);
  };

  const text = (key: string, label: string, current: string, numeric = true) => (
    <Field label={label}>
      <Input
        className={numeric ? "h-9 w-28" : "h-9 w-64"}
        inputMode={numeric ? "decimal" : undefined}
        value={value(key, current)}
        onChange={(e) => {
          type(key, e.target.value);
        }}
      />
    </Field>
  );

  const select = (
    label: string,
    current: string,
    options: ReadonlyArray<{ value: string; label: string }>,
    onPick: (next: string) => void,
  ) => (
    <Field label={label}>
      <select
        aria-label={label}
        className={SELECT}
        value={current}
        onChange={(e) => {
          onPick(e.target.value);
        }}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </Field>
  );

  const units = (list: string[], current: string) => [
    { value: "", label: "unit…" },
    ...[...new Set([...list, ...(current ? [current] : [])])].map((u) => ({ value: u, label: u })),
  ];

  return (
    <form
      className="mt-3 space-y-4"
      aria-label={`Edit ${row.productName}`}
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      {canWrite ? (
        <>
          <Section title="Details">
            {text("name", "Name", row.productName, false)}
            {text("hsn", "HSN", row.hsnCode ?? "")}
            {text("gst", "Product GST %", String(row.gstRate ?? ""))}
          </Section>
          <Section title="Descriptions">
            {DESCRIPTIONS.map((f) => (
              <div key={f.column} className="w-full">
                <Field label={f.label}>
                  <Textarea
                    aria-label={f.label}
                    value={value(f.column, String(storedValue(row.stored, f.column) ?? ""))}
                    onChange={(e) => {
                      type(f.column, e.target.value);
                    }}
                  />
                </Field>
              </div>
            ))}
            {canDraft ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={drafting || saving}
                onClick={() => void writeWithAi()}
              >
                {drafting ? "Writing…" : "Write with AI"}
              </Button>
            ) : null}
          </Section>
          <Section title="Weights">
            {WEIGHT_FIELDS.map((f) => (
              <div key={f.key}>{text(`weight.${f.key}`, f.label, shownWeight(row, f.key))}</div>
            ))}
          </Section>
        </>
      ) : null}
      {canPrice ? (
        <Section title="Price (needs approval in Central)">
          {pending.map((p) => (
            <p
              key={`${p.channel}-${p.amount}`}
              className="w-full text-[11px] text-muted-foreground"
            >
              {pendingPriceLabel(p)}
            </p>
          ))}
          {select("Price type", channel, PRICE_CHANNEL_OPTIONS, (next) => {
            drop(keysOf("price."));
            setChannel(next);
          })}
          {text("price.amount", "Price ₹", priceNow.amount)}
          {select("Per", price.uom, units(PRICE_UNITS, price.uom), (next) => {
            type("price.uom", next);
          })}
          {text("price.gst", "GST % on price", priceNow.gst)}
          {select(
            "GST in price",
            String(price.taxInclusive),
            [
              { value: "false", label: "Extra" },
              { value: "true", label: "Included" },
            ],
            (next) => {
              type("price.inclusive", next);
            },
          )}
          <p className="w-full text-[11px] text-muted-foreground">
            {priceWaiting
              ? "A change for this price type is already waiting in Central."
              : priceRule
                ? "Showing the current price."
                : "No price of this type yet."}
          </p>
        </Section>
      ) : null}
      {canMoq ? (
        <Section title="Minimum order and carton (needs approval in Central)">
          {select(
            "Sales channel",
            moqChannel,
            MOQ_CHANNELS.map((c) => ({ value: c, label: c })),
            (next) => {
              drop(keysOf("moq."));
              setMoqChannel(next);
            },
          )}
          {text("moq.quantity", "MOQ", shown(moqRule, "moq_value"))}
          {select("MOQ unit", moq.uom, units(MOQ_UNITS, moq.uom), (next) => {
            type("moq.uom", next);
          })}
          {text("moq.step", "Order step", shown(moqRule, "increment_value"))}
          {text("moq.carton", "Qty per full carton", shown(moqRule, "min_carton_qty"))}
          <p className="w-full text-[11px] text-muted-foreground">
            {moqRule ? "Showing the current rule. A blank step or carton quantity keeps it." : ""}
          </p>
        </Section>
      ) : null}
      {canWrite || canPrice || canMoq ? (
        <Button type="submit" size="sm" disabled={saving || nothingChanged}>
          {saving ? "Saving…" : "Save changes"}
        </Button>
      ) : null}
      {problems.length ? (
        <ul role="alert" className="text-xs text-destructive">
          {problems.map((problem) => (
            <li key={problem}>{problem}</li>
          ))}
        </ul>
      ) : null}
      {done ? <output className="block text-xs text-muted-foreground">{done}</output> : null}
    </form>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset className="space-y-2">
      <legend className="text-xs font-medium">{title}</legend>
      <div className="flex flex-wrap items-end gap-3">{children}</div>
    </fieldset>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: the control is passed in as children
    <label className="block space-y-1">
      <span className="block text-[11px] text-muted-foreground">{label}</span>
      {children}
    </label>
  );
}
