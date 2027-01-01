import { useState } from "react";
import { toast } from "sonner";
import { ProductMediaUploader } from "@/components/ProductMediaUploader";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { ProductQualityQueueRow } from "@/features/productQuality/productQualityQueue";
import { normalizeBulkQualityUpdate } from "@/features/productQuality/productQualityQueue";
import {
  defaultPriceUnit,
  type PendingPrice,
  PRICE_CHANNEL_OPTIONS,
  PRICE_UNITS,
  pendingPriceLabel,
  priceError,
  renameProduct,
  submitPrice,
  type WeightBasis,
  weightError,
  writeTaxField,
  writeWeight,
} from "@/features/productQuality/qualityFixes";

const SELECT = "h-9 rounded-md border bg-background px-2 text-sm";

/** The fields for exactly what this product is missing, saved with one button. */
export function QueueRowFix({
  row,
  pending,
  canWrite,
  canPrice,
  onSaved,
}: {
  row: ProductQualityQueueRow;
  pending: PendingPrice[];
  canWrite: boolean;
  canPrice: boolean;
  onSaved: () => Promise<void> | void;
}) {
  const needs = (issue: ProductQualityQueueRow["issues"][number]) => row.issues.includes(issue);
  const [name, setName] = useState(row.productName);
  const [hsn, setHsn] = useState("");
  const [gst, setGst] = useState("");
  const [weight, setWeight] = useState("");
  const [basis, setBasis] = useState<WeightBasis>("piece");
  const [channel, setChannel] = useState("b2b");
  const [amount, setAmount] = useState("");
  const [unit, setUnit] = useState<string | null>(null);
  const [taxInclusive, setTaxInclusive] = useState(false);
  const [priceGstValue, setPriceGstValue] = useState("");
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState("");
  const [done, setDone] = useState("");
  const [photoOpen, setPhotoOpen] = useState(false);

  const priceWaiting = pending.some((p) => p.channel === channel);
  const price = {
    channel,
    amount,
    uom: unit ?? defaultPriceUnit(row, channel),
    // A GST typed for the tax field also applies to the price.
    gstRate: priceGstValue || gst,
    taxInclusive,
  };

  const renaming =
    canWrite && needs("duplicate_name") && name.trim() !== row.productName && name.trim() !== "";
  const sendingPrice = canPrice && needs("missing_price") && amount.trim() !== "" && !priceWaiting;
  const nothingTyped = !renaming && !sendingPrice && !hsn.trim() && !gst.trim() && !weight.trim();

  const save = async () => {
    setProblem("");
    setDone("");
    // Check everything first, so a typing mistake saves nothing.
    const taxes = [
      { field: "hsn_code" as const, value: hsn, from: row.hsnCode },
      { field: "gst_rate" as const, value: gst, from: row.gstRate },
    ].filter((t) => t.value.trim());
    const checked = taxes.map((t) => ({
      ...t,
      result: normalizeBulkQualityUpdate({
        productIds: [row.productId],
        field: t.field,
        value: t.value,
      }),
    }));
    const errors = [
      ...checked.map((t) => (t.result.ok ? null : t.result.error)),
      weight.trim() ? weightError(weight) : null,
      sendingPrice ? priceError(row, price) : null,
    ].filter(Boolean);
    if (errors.length) {
      setProblem(errors.join(" "));
      return;
    }

    setSaving(true);
    const failed: string[] = [];
    const saved: string[] = [];
    // What saved is cleared; what failed stays typed beside its reason.
    const note = (label: string, reason: string | null, clear?: () => void) => {
      if (reason) failed.push(`${label}: ${reason}`);
      else {
        saved.push(label);
        clear?.();
      }
    };
    try {
      for (const t of checked) {
        if (!t.result.ok) continue;
        note(
          t.field === "hsn_code" ? "HSN" : "GST",
          await writeTaxField(t.field, {
            productId: row.productId,
            from: t.from,
            to: t.result.value,
            storedGst: row.storedGst,
          }),
          () => {
            (t.field === "hsn_code" ? setHsn : setGst)("");
          },
        );
      }
      if (weight.trim()) {
        note("Weight", await writeWeight(row, basis, weight), () => {
          setWeight("");
        });
      }
      if (sendingPrice) {
        const result = await submitPrice(row, price);
        if (!result.ok) failed.push(`Price: ${result.reason}`);
        else if (result.alreadyPending) {
          failed.push(
            `Price not sent: a ${channel.toUpperCase()} price is already waiting in Central. Approve or reject that one first.`,
          );
        } else
          note("Price sent for approval", null, () => {
            setAmount("");
          });
      }
      // Last, because the other writes do not depend on the name.
      if (renaming) note("Name", await renameProduct(row, name));
      setProblem(failed.join(" · "));
      setDone(saved.length ? `Saved: ${saved.join(" · ")}` : "");
      // Also as a toast: the row may leave the current filter after the reload.
      if (failed.length) toast.error(`${row.productName}: ${failed.join(" · ")}`);
      if (saved.length) await onSaved();
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "Could not save. Refresh before retrying.");
    } finally {
      setSaving(false);
    }
  };

  const closePhoto = (open: boolean) => {
    setPhotoOpen(open);
    if (!open) void onSaved();
  };

  return (
    <form
      className="mt-3 space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      {pending.map((p) => (
        <p key={`${p.channel}-${p.amount}`} className="text-xs text-muted-foreground">
          {pendingPriceLabel(p)}
        </p>
      ))}
      <div className="flex flex-wrap items-end gap-3">
        {canWrite && needs("duplicate_name") ? (
          <Field label="Name">
            <Input
              aria-label="Name"
              className="h-9 w-64"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
              }}
            />
          </Field>
        ) : null}
        {canPrice && needs("missing_price") ? (
          <Field label="Price (needs approval)">
            <div className="flex flex-wrap gap-1">
              <select
                aria-label="Price type"
                className={SELECT}
                value={channel}
                onChange={(e) => {
                  setChannel(e.target.value);
                  setUnit(null);
                  setTaxInclusive(
                    PRICE_CHANNEL_OPTIONS.find((o) => o.value === e.target.value)?.taxInclusive ??
                      false,
                  );
                }}
              >
                {PRICE_CHANNEL_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
              <Input
                aria-label="Price in rupees"
                className="h-9 w-24"
                inputMode="decimal"
                placeholder="₹"
                value={amount}
                disabled={priceWaiting}
                onChange={(e) => {
                  setAmount(e.target.value);
                }}
              />
              <select
                aria-label="Price is per"
                className={SELECT}
                value={price.uom}
                onChange={(e) => {
                  setUnit(e.target.value);
                }}
              >
                <option value="">per…</option>
                {PRICE_UNITS.map((u) => (
                  <option key={u} value={u}>
                    per {u}
                  </option>
                ))}
              </select>
              <Input
                aria-label="GST % on this price"
                className="h-9 w-20"
                inputMode="decimal"
                placeholder={row.gstRate === null ? "GST %" : `GST ${row.gstRate}%`}
                value={priceGstValue}
                onChange={(e) => {
                  setPriceGstValue(e.target.value);
                }}
              />
              <select
                aria-label="GST in price"
                className={SELECT}
                value={taxInclusive ? "included" : "extra"}
                onChange={(e) => {
                  setTaxInclusive(e.target.value === "included");
                }}
              >
                <option value="extra">GST extra</option>
                <option value="included">GST included</option>
              </select>
            </div>
          </Field>
        ) : null}
        {canWrite && needs("missing_weight") ? (
          <Field label="Weight">
            <div className="flex gap-1">
              <Input
                aria-label="Weight in grams"
                className="h-9 w-24"
                inputMode="decimal"
                placeholder="grams"
                value={weight}
                onChange={(e) => {
                  setWeight(e.target.value);
                }}
              />
              <select
                aria-label="Weight is for"
                className={SELECT}
                value={basis}
                onChange={(e) => {
                  setBasis(e.target.value as WeightBasis);
                }}
              >
                <option value="piece">g per piece</option>
                <option value="pack">g per pack</option>
              </select>
            </div>
          </Field>
        ) : null}
        {canWrite && needs("missing_gst_hsn") && row.hsnCode === null ? (
          <Field label="HSN">
            <Input
              aria-label="HSN"
              className="h-9 w-32"
              inputMode="numeric"
              value={hsn}
              onChange={(e) => {
                setHsn(e.target.value);
              }}
            />
          </Field>
        ) : null}
        {canWrite && needs("missing_gst_hsn") && row.gstRate === null ? (
          <Field label="GST %">
            <Input
              aria-label="GST %"
              className="h-9 w-20"
              inputMode="decimal"
              value={gst}
              onChange={(e) => {
                setGst(e.target.value);
              }}
            />
          </Field>
        ) : null}
        {canWrite || canPrice ? (
          <Button type="submit" size="sm" disabled={saving || nothingTyped}>
            {saving ? "Saving…" : "Save"}
          </Button>
        ) : null}
        {needs("missing_photo") ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => {
              setPhotoOpen(true);
            }}
          >
            Add photo
          </Button>
        ) : null}
      </div>
      {problem ? (
        <p role="alert" className="text-xs text-destructive">
          {problem}
        </p>
      ) : null}
      {done ? <output className="block text-xs text-muted-foreground">{done}</output> : null}
      {needs("missing_photo") ? (
        <Dialog open={photoOpen} onOpenChange={closePhoto}>
          <DialogContent className="max-h-[85vh] max-w-lg overflow-y-auto">
            <DialogHeader>
              <DialogTitle>Photo for {row.productName}</DialogTitle>
            </DialogHeader>
            <ProductMediaUploader
              productId={row.productId}
              productSku={row.sku}
              currentHero={row.heroUrl}
              variant="hero-only"
            />
          </DialogContent>
        </Dialog>
      ) : null}
    </form>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: the control is passed in as children
    <label className="block space-y-1">
      <span className="block text-xs text-muted-foreground">{label}</span>
      {children}
    </label>
  );
}
