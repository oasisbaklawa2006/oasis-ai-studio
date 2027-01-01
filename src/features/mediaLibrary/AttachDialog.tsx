import { Loader2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { MEDIA_TYPE_LABELS } from "@/features/productAuthority/productMediaPersistence";
import { REPLACE_LABEL } from "./heavyPhotos";
import { attachToProduct, type LibraryAsset } from "./library";
import { type PickableProduct, productLabel, suggestProduct } from "./suggestProduct";

const typeLabels = new Map(Object.entries(MEDIA_TYPE_LABELS));
const PHOTO_TYPES = [
  "hero_image",
  "white_background",
  "lifestyle",
  "closeup",
  "side_angle",
  "top_angle",
  "45_angle",
  "hamper_open",
  "hamper_closed",
  "label_image",
  "raw_photo",
];

const defaultType = (asset: LibraryAsset) => {
  if (asset.mime_type === "video/mp4") return "video";
  return asset.labels.includes(REPLACE_LABEL) ? "hero_image" : "lifestyle";
};

type Choice = { productId: string; type: string };

const selectClass = "h-10 w-full rounded-md border bg-background px-3 text-sm disabled:opacity-50";

interface Props {
  assets: LibraryAsset[];
  previews: Map<string, string>;
  products: PickableProduct[];
  onClose: () => void;
  /** Called with the photos that were sent for review. */
  onSent: (ids: string[]) => void;
}

export function AttachDialog({ assets, previews, products, onClose, onSent }: Props) {
  const [queue, setQueue] = useState(assets);
  const [choices, setChoices] = useState(
    () =>
      new Map<string, Choice>(
        assets.map((asset) => [
          asset.id,
          {
            productId: suggestProduct(asset.title, products) ?? "",
            type: defaultType(asset),
          },
        ]),
      ),
  );
  const [sending, setSending] = useState(false);

  const choose = (id: string, change: Partial<Choice>) => {
    setChoices((current) => {
      const next = new Map(current);
      next.set(id, { ...(next.get(id) as Choice), ...change });
      return next;
    });
  };

  const ready = queue.every((asset) => choices.get(asset.id)?.productId);

  const send = async () => {
    setSending(true);
    const sent: string[] = [];
    for (const asset of queue) {
      const { productId, type } = choices.get(asset.id) as Choice;
      try {
        await attachToProduct(asset, productId, type);
        sent.push(asset.id);
      } catch (error) {
        toast.error(
          `${asset.title}: ${error instanceof Error ? error.message : "could not be attached"}`,
        );
      }
    }
    setSending(false);
    if (sent.length > 0) {
      toast.success(`${sent.length} sent for review. Customers see them after approval.`);
      onSent(sent);
    }
    // Anything that failed stays here to try again.
    const left = queue.filter((asset) => !sent.includes(asset.id));
    if (left.length === 0) onClose();
    else setQueue(left);
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !sending) onClose();
      }}
    >
      <DialogContent className="max-h-[92dvh] w-[calc(100%_-_2rem)] max-w-2xl overflow-y-auto rounded-lg sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Attach to products</DialogTitle>
        </DialogHeader>
        {queue.length > 1 && (
          <label className="block text-sm">
            <span className="mb-1 block font-medium">Same product for all</span>
            <select
              className={selectClass}
              value=""
              disabled={sending}
              onChange={(event) => {
                for (const asset of queue) choose(asset.id, { productId: event.target.value });
              }}
            >
              <option value="">Choose once for every photo</option>
              {products.map((product) => (
                <option key={product.id} value={product.id}>
                  {productLabel(product)}
                </option>
              ))}
            </select>
          </label>
        )}
        <ul className="space-y-3">
          {queue.map((asset) => {
            const choice = choices.get(asset.id) as Choice;
            return (
              <li key={asset.id} className="flex gap-3 rounded-md border p-3">
                {asset.mime_type.startsWith("image/") ? (
                  <img
                    src={previews.get(asset.file_path)}
                    alt={asset.title}
                    className="h-16 w-16 shrink-0 rounded object-cover"
                  />
                ) : (
                  <span className="h-16 w-16 shrink-0 rounded bg-muted text-center text-xs leading-[4rem]">
                    Video
                  </span>
                )}
                <div className="min-w-0 flex-1 space-y-2">
                  <p className="truncate text-sm font-medium">{asset.title}</p>
                  <div className="grid gap-2 sm:grid-cols-[2fr_1fr]">
                    <select
                      aria-label={`Product for ${asset.title}`}
                      className={selectClass}
                      value={choice.productId}
                      disabled={sending}
                      onChange={(event) => {
                        choose(asset.id, { productId: event.target.value });
                      }}
                    >
                      <option value="">Choose a product</option>
                      {products.map((product) => (
                        <option key={product.id} value={product.id}>
                          {productLabel(product)}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label={`Use of ${asset.title}`}
                      className={selectClass}
                      value={choice.type}
                      disabled={sending || asset.mime_type === "video/mp4"}
                      onChange={(event) => {
                        choose(asset.id, { type: event.target.value });
                      }}
                    >
                      {(asset.mime_type === "video/mp4" ? ["video"] : PHOTO_TYPES).map((type) => (
                        <option key={type} value={type}>
                          {typeLabels.get(type) ?? type}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
        <p className="text-xs text-muted-foreground">
          A product is filled in when the photo's name matches one. Check it before sending.
        </p>
        <Button disabled={!ready || sending} onClick={() => void send()}>
          {sending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          Send {queue.length} for review
        </Button>
      </DialogContent>
    </Dialog>
  );
}
