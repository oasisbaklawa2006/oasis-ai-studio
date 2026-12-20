import { MediaPreviewImage } from "@/components/MediaPreviewImage";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  PA_VISUAL_SOP_SLOT_KEYS,
  paVisualSopSlotLabels,
  type PaVisualSopPayload,
  type PaVisualSopSlotKey,
} from "@/features/paVisualSop/paVisualSopBridge";

type Props = {
  sku: string;
  productId: string | null;
  value: PaVisualSopPayload | null;
  onChange: (next: PaVisualSopPayload) => void;
};

function normaliseValue(
  value: PaVisualSopPayload | null,
  sku: string,
  productId: string | null,
): PaVisualSopPayload {
  if (value?.schema === "pa_visual_sop_v1") {
    return { ...value, sku: sku || value.sku, product_id: productId ?? value.product_id };
  }
  return {
    schema: "pa_visual_sop_v1",
    sku: sku || null,
    product_id: productId,
    slots: PA_VISUAL_SOP_SLOT_KEYS.map((key) => ({ key, image_url: null })),
  };
}

export function PaVisualSopPanel({ sku, productId, value, onChange }: Props) {
  const payload = normaliseValue(value, sku, productId);
  const setSlot = (key: PaVisualSopSlotKey, imageUrl: string) => {
    onChange({
      ...payload,
      slots: payload.slots.map((slot) =>
        slot.key === key ? { ...slot, image_url: imageUrl.trim() || null } : slot,
      ),
    });
  };

  return (
    <div className="card-elevated p-6 space-y-4">
      <div>
        <h3 className="type-section">P&A visual SOP references</h3>
        <p className="type-meta text-muted-foreground mt-1">
          Link each SKU stage for Central P&A TV / handheld. URLs only — imagery stays unmodified
          (5600K studio reference).
        </p>
      </div>
      <div className="grid sm:grid-cols-2 gap-4">
        {PA_VISUAL_SOP_SLOT_KEYS.map((key) => {
          const slot = payload.slots.find((s) => s.key === key) ?? {
            key,
            image_url: null,
          };
          const labels = paVisualSopSlotLabels(key);
          return (
            <div key={key} className="rounded-lg border border-border/60 p-3 space-y-2 bg-card">
              <div>
                <Label className="type-meta">{labels.en}</Label>
                <p className="type-caption text-muted-foreground">{labels.hi}</p>
              </div>
              <Input
                value={slot.image_url ?? ""}
                onChange={(e) => {
                  setSlot(key, e.target.value);
                }}
                placeholder="https://… reference image"
                aria-label={`${labels.en} reference URL`}
              />
              {slot.image_url ? (
                <div className="luxe-media rounded-md border overflow-hidden max-h-40">
                  <MediaPreviewImage
                    url={slot.image_url}
                    alt={labels.en}
                    className="h-full w-full object-cover"
                  />
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}
