import { Loader2, RotateCw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { decodeImage } from "./convertImage";
import {
  centredCrop,
  covers,
  dragCrop,
  fitWithin,
  isInside,
  MAX_SIDE,
  moveCrop,
  type Rect,
  rotatedSize,
  type Size,
} from "./geometry";
import { type LibraryAsset, originalOf, saveEditedCopy, updateAsset } from "./library";

const SHAPES = [
  { label: "Free", ratio: null },
  { label: "Square", ratio: 1 },
  { label: "Portrait 4:5", ratio: 4 / 5 },
  { label: "Wide banner 16:9", ratio: 16 / 9 },
];
const SIZES = [MAX_SIDE, 1600, 800, 400];
const PREVIEW_SIDE = 900;

interface Props {
  asset: LibraryAsset;
  onClose: () => void;
  onSaved: () => void;
}

export function EditDialog({ asset, onClose, onSaved }: Props) {
  const isImage = asset.mime_type.startsWith("image/");
  const [title, setTitle] = useState(asset.title);
  const [labels, setLabels] = useState(asset.labels.join(", "));
  const [picture, setPicture] = useState<ImageBitmap | null>(null);
  const [turns, setTurns] = useState(0);
  const [ratio, setRatio] = useState<number | null>(null);
  const [crop, setCrop] = useState<Rect | null>(null);
  const [maxSide, setMaxSide] = useState(MAX_SIDE);
  const [lossless, setLossless] = useState(false);
  const [busy, setBusy] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ from: { x: number; y: number }; start: Rect | null } | null>(null);

  useEffect(() => {
    if (!isImage) return;
    let current = true;
    let opened: ImageBitmap | null = null;
    originalOf(asset)
      .then(decodeImage)
      .then((bitmap) => {
        opened = bitmap;
        if (current) setPicture(bitmap);
        else bitmap.close();
      })
      .catch((error) => toast.error(error instanceof Error ? error.message : "Could not open"));
    return () => {
      current = false;
      opened?.close();
    };
  }, [asset, isImage]);

  const size: Size | null = picture ? rotatedSize(picture, turns) : null;
  const area = crop ?? (size ? centredCrop(size, ratio) : null);
  const result = area ? fitWithin(area, maxSide) : null;

  useEffect(() => {
    const element = canvas.current;
    const context = element?.getContext("2d");
    if (!element || !context || !picture) return;
    const turned = rotatedSize(picture, turns);
    const shown = fitWithin(turned, PREVIEW_SIDE);
    const scale = shown.width / turned.width;
    element.width = shown.width;
    element.height = shown.height;
    context.save();
    context.translate(shown.width / 2, shown.height / 2);
    context.rotate((turns * Math.PI) / 2);
    context.drawImage(
      picture,
      (-picture.width * scale) / 2,
      (-picture.height * scale) / 2,
      picture.width * scale,
      picture.height * scale,
    );
    context.restore();
    const box = crop ?? centredCrop(turned, ratio);
    // Shade everything outside the crop.
    context.fillStyle = "rgba(0,0,0,0.5)";
    context.beginPath();
    context.rect(0, 0, shown.width, shown.height);
    context.rect(box.x * scale, box.y * scale, box.width * scale, box.height * scale);
    context.fill("evenodd");
    context.strokeStyle = "white";
    context.lineWidth = 2;
    context.strokeRect(box.x * scale, box.y * scale, box.width * scale, box.height * scale);
  }, [picture, turns, ratio, crop]);

  const pointAt = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    return {
      x: ((event.clientX - bounds.left) / bounds.width) * (size?.width ?? 0),
      y: ((event.clientY - bounds.top) / bounds.height) * (size?.height ?? 0),
    };
  };

  const labelList = () => [
    ...new Set(
      labels
        .split(",")
        .map((label) => label.trim().toLowerCase())
        .filter(Boolean),
    ),
  ];

  const save = async (work: () => Promise<void>, done: string) => {
    setBusy(true);
    try {
      await work();
      toast.success(done);
      onSaved();
      onClose();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save");
      setBusy(false);
    }
  };

  const changed = Boolean(crop) || turns !== 0 || ratio !== null || maxSide !== MAX_SIDE;

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      <DialogContent className="max-h-[92dvh] w-[calc(100%_-_2rem)] max-w-3xl overflow-y-auto rounded-lg sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Edit photo</DialogTitle>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <Label htmlFor="library-title">Name</Label>
            <Input
              id="library-title"
              value={title}
              disabled={busy}
              maxLength={200}
              onChange={(event) => {
                setTitle(event.target.value);
              }}
            />
          </div>
          <div>
            <Label htmlFor="library-labels">Labels, separated by commas</Label>
            <Input
              id="library-labels"
              value={labels}
              disabled={busy}
              onChange={(event) => {
                setLabels(event.target.value);
              }}
            />
          </div>
        </div>
        <Button
          variant="outline"
          disabled={busy || !title.trim()}
          onClick={() =>
            void save(
              () => updateAsset(asset.id, { title: title.trim(), labels: labelList() }),
              "Name and labels saved",
            )
          }
        >
          Save name and labels
        </Button>

        {isImage &&
          (picture ? (
            <>
              <canvas
                ref={canvas}
                aria-label="Drag to choose the part to keep"
                className="mx-auto max-h-[45dvh] max-w-full touch-none cursor-crosshair rounded-md"
                onPointerDown={(event) => {
                  event.currentTarget.setPointerCapture(event.pointerId);
                  const from = pointAt(event);
                  // A drag inside the bright box moves it, also straight after a rotate when the
                  // box is still the default one. A box covering everything is redrawn instead.
                  const inside = area && size && isInside(area, from) && !covers(area, size);
                  drag.current = { from, start: inside ? area : null };
                }}
                onPointerMove={(event) => {
                  if (!drag.current || !size) return;
                  const { from, start } = drag.current;
                  const to = pointAt(event);
                  if (start) setCrop(moveCrop(size, start, to.x - from.x, to.y - from.y));
                  else if (Math.abs(to.x - from.x) > 8 && Math.abs(to.y - from.y) > 8) {
                    setCrop(dragCrop(size, from, to, ratio));
                  }
                }}
                onPointerUp={() => {
                  drag.current = null;
                }}
              />
              <div className="flex flex-wrap gap-2">
                {SHAPES.map((shape) => (
                  <Button
                    key={shape.label}
                    size="sm"
                    variant={ratio === shape.ratio ? "default" : "outline"}
                    aria-pressed={ratio === shape.ratio}
                    disabled={busy}
                    onClick={() => {
                      setRatio(shape.ratio);
                      setCrop(size ? centredCrop(size, shape.ratio) : null);
                    }}
                  >
                    {shape.label}
                  </Button>
                ))}
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => {
                    setTurns((turns + 1) % 4);
                    setCrop(null);
                  }}
                >
                  <RotateCw className="mr-1 h-4 w-4" />
                  Rotate
                </Button>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-sm">
                <label className="flex items-center gap-2">
                  Longest side
                  <select
                    className="h-9 rounded-md border bg-background px-2"
                    value={maxSide}
                    disabled={busy}
                    onChange={(event) => {
                      setMaxSide(Number(event.target.value));
                    }}
                  >
                    {SIZES.map((side) => (
                      <option key={side} value={side}>
                        {side} px
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={lossless}
                    disabled={busy}
                    onChange={(event) => {
                      setLossless(event.target.checked);
                    }}
                  />
                  Logo or artwork: keep every pixel
                </label>
                {result && (
                  <span className="text-muted-foreground">
                    Result: {result.width} × {result.height}
                  </span>
                )}
              </div>
              <Button
                disabled={busy || !title.trim() || !(changed || lossless)}
                onClick={() =>
                  void save(
                    () =>
                      saveEditedCopy(
                        { ...asset, labels: labelList() },
                        { quarterTurns: turns, crop: area ?? undefined, maxSide },
                        title.trim(),
                        lossless,
                      ),
                    "Saved as a new photo. The original is unchanged.",
                  )
                }
              >
                {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Save as new photo
              </Button>
            </>
          ) : (
            <p role="status" className="py-8 text-center text-sm text-muted-foreground">
              Opening the original…
            </p>
          ))}
      </DialogContent>
    </Dialog>
  );
}
