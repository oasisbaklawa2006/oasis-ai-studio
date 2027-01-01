import { Camera, FolderPlus, Loader2, Upload } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { LoadFailed } from "@/components/LoadFailed";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";
import { AttachDialog } from "./AttachDialog";
import { EditDialog } from "./EditDialog";
import { bringIn, heavyPhotos, type PhotoProduct } from "./heavyPhotos";
import {
  addToLibrary,
  createFolder,
  LIBRARY_IMAGE_TYPES,
  LIBRARY_VIDEO_TYPES,
  type Library,
  type LibraryAsset,
  loadLibrary,
  refusal,
  sha256,
  signPaths,
  updateAsset,
} from "./library";

const SHOWN = 48;
const NO_FOLDER = "none";
const selectClass = "h-10 rounded-md border bg-background px-3 text-sm";

const size = (bytes: number) =>
  bytes >= 1_048_576 ? `${(bytes / 1_048_576).toFixed(1)} MB` : `${Math.ceil(bytes / 1024)} KB`;

const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : "Something went wrong";

export function PhotoLibrary() {
  const [library, setLibrary] = useState<Library | null>(null);
  const [previews, setPreviews] = useState(new Map<string, string>());
  const [products, setProducts] = useState<PhotoProduct[]>([]);
  const [failed, setFailed] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [lossless, setLossless] = useState(false);
  const [folder, setFolder] = useState("");
  const [label, setLabel] = useState("");
  const [search, setSearch] = useState("");
  const [onlyUnattached, setOnlyUnattached] = useState(false);
  const [limit, setLimit] = useState(SHOWN);
  const [selected, setSelected] = useState(new Set<string>());
  const [editing, setEditing] = useState<LibraryAsset | null>(null);
  const [attaching, setAttaching] = useState<LibraryAsset[] | null>(null);
  const [newFolder, setNewFolder] = useState<string | null>(null);
  const [newLabel, setNewLabel] = useState("");
  const [over, setOver] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    try {
      const next = await loadLibrary();
      setLibrary(next);
      setFailed(false);
      setPreviews(await signPaths(next.assets.map((asset) => asset.file_path)));
    } catch (error) {
      setFailed(true);
      toast.error(`Photo library could not load: ${messageOf(error)}`);
    }
  }, []);

  useEffect(() => {
    void load();
    void supabase
      .from("products")
      .select("id,product_name,name,sku,hero_image_url,image_url")
      .eq("is_active", true)
      .order("product_name")
      .then(({ data, error }) => {
        if (error) toast.error("The product list could not load.");
        else setProducts(data ?? []);
      });
  }, [load]);

  const assets = library?.assets ?? [];
  const attached = new Map<string, number>();
  for (const use of library?.uses ?? []) {
    attached.set(use.asset_id, (attached.get(use.asset_id) ?? 0) + 1);
  }
  const folderName = new Map((library?.folders ?? []).map(({ id, name }) => [id, name]));
  const labels = [...new Set(assets.flatMap((asset) => asset.labels))].sort((a, b) =>
    a.localeCompare(b),
  );
  const query = search.trim().toLowerCase();
  const matches = assets.filter(
    (asset) =>
      (!folder || (folder === NO_FOLDER ? !asset.folder_id : asset.folder_id === folder)) &&
      (!label || asset.labels.includes(label)) &&
      (!onlyUnattached || !attached.has(asset.id)) &&
      (!query ||
        asset.title.toLowerCase().includes(query) ||
        asset.labels.some((item) => item.includes(query))),
  );
  const chosen = assets.filter((asset) => selected.has(asset.id));
  const heavy = library ? heavyPhotos(products, library) : [];

  const bringInHeavy = async () => {
    if (!library || progress) return;
    setProgress({ done: 0, total: heavy.length });
    try {
      const failed = await bringIn(heavy, library, (done) => {
        setProgress({ done, total: heavy.length });
      });
      if (failed.length > 0) toast.error(`Could not bring in: ${failed.join(", ")}`);
      else toast.success("Brought in. Check them, then attach each as the main photo.");
    } catch (error) {
      toast.error(messageOf(error));
    }
    setProgress(null);
    await load();
  };

  const add = async (list: FileList | null) => {
    const files = Array.from(list ?? []);
    if (files.length === 0 || progress) return;
    const known = new Set(assets.map((asset) => asset.content_sha256));
    const folderId = folder && folder !== NO_FOLDER ? folder : null;
    let added = 0;
    setProgress({ done: 0, total: files.length });
    for (const [index, file] of files.entries()) {
      try {
        const problem = refusal(file);
        if (problem) throw new Error(problem);
        const fingerprint = await sha256(file);
        if (known.has(fingerprint)) {
          toast.info(`"${file.name}" is already in the library.`);
        } else {
          await addToLibrary(file, { folderId, lossless });
          known.add(fingerprint);
          added += 1;
        }
      } catch (error) {
        toast.error(`${file.name}: ${messageOf(error)}`);
      }
      setProgress({ done: index + 1, total: files.length });
    }
    setProgress(null);
    if (added > 0) toast.success(`${added} added to the library`);
    await load();
  };

  const changeChosen = async (
    change: (asset: LibraryAsset) => Parameters<typeof updateAsset>[1],
    done: string,
  ) => {
    let count = 0;
    for (const asset of chosen) {
      try {
        await updateAsset(asset.id, change(asset));
        count += 1;
      } catch (error) {
        toast.error(`${asset.title}: ${messageOf(error)}`);
      }
    }
    if (count > 0) toast.success(`${count} ${done}`);
    await load();
  };

  const addFolder = async () => {
    if (!newFolder?.trim()) return;
    try {
      const id = await createFolder(newFolder);
      setNewFolder(null);
      await load();
      setFolder(id);
    } catch (error) {
      toast.error(messageOf(error));
    }
  };

  const toggle = (id: string) => {
    setSelected((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  };

  return (
    <div className="space-y-4">
      {/* biome-ignore lint/a11y/noStaticElementInteractions: dropping is an extra; the buttons do the same */}
      <div
        className={cn(
          "rounded-lg border-2 border-dashed p-5 text-center",
          over ? "border-primary bg-muted" : "border-border",
        )}
        onDragOver={(event) => {
          event.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => {
          setOver(false);
        }}
        onDrop={(event) => {
          event.preventDefault();
          setOver(false);
          void add(event.dataTransfer.files);
        }}
      >
        <p className="mb-3 text-sm text-muted-foreground">
          Drop photos here. No product needed. They are made into light WebP copies and the
          originals are kept.
        </p>
        <div className="flex flex-wrap justify-center gap-2">
          <Button disabled={Boolean(progress)} onClick={() => picker.current?.click()}>
            {progress ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <Upload className="mr-2 h-4 w-4" />
            )}
            Add photos
          </Button>
          <Button
            variant="outline"
            disabled={Boolean(progress)}
            onClick={() => camera.current?.click()}
          >
            <Camera className="mr-2 h-4 w-4" />
            Take photo
          </Button>
        </div>
        <label className="mt-3 inline-flex items-center gap-2 text-xs text-muted-foreground">
          <input
            type="checkbox"
            checked={lossless}
            onChange={(event) => {
              setLossless(event.target.checked);
            }}
          />
          These are logos or artwork: keep every pixel
        </label>
        {progress && (
          <p role="status" className="mt-2 text-sm">
            Adding {Math.min(progress.done + 1, progress.total)} of {progress.total}…
          </p>
        )}
        <input
          ref={picker}
          type="file"
          multiple
          hidden
          data-testid="library-files"
          accept={[...LIBRARY_IMAGE_TYPES, ...LIBRARY_VIDEO_TYPES].join(",")}
          onChange={(event) => {
            void add(event.currentTarget.files);
            event.currentTarget.value = "";
          }}
        />
        <input
          ref={camera}
          type="file"
          accept="image/*"
          capture="environment"
          hidden
          onChange={(event) => {
            void add(event.currentTarget.files);
            event.currentTarget.value = "";
          }}
        />
      </div>

      {heavy.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3 text-sm">
          <span>{heavy.length} products still show a heavy PNG or JPEG photo.</span>
          <Button size="sm" variant="outline" disabled={Boolean(progress)} onClick={bringInHeavy}>
            Make WebP copies to review
          </Button>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Input
          aria-label="Search photos"
          placeholder="Search name or label"
          className="w-full sm:w-56"
          value={search}
          onChange={(event) => {
            setSearch(event.target.value);
          }}
        />
        <select
          aria-label="Folder"
          className={selectClass}
          value={folder}
          onChange={(event) => {
            setFolder(event.target.value);
          }}
        >
          <option value="">All folders</option>
          <option value={NO_FOLDER}>Not in a folder</option>
          {library?.folders.map(({ id, name }) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
        {labels.length > 0 && (
          <select
            aria-label="Label"
            className={selectClass}
            value={label}
            onChange={(event) => {
              setLabel(event.target.value);
            }}
          >
            <option value="">All labels</option>
            {labels.map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
        )}
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={onlyUnattached}
            onChange={(event) => {
              setOnlyUnattached(event.target.checked);
            }}
          />
          Not attached yet
        </label>
        {newFolder === null ? (
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setNewFolder("");
            }}
          >
            <FolderPlus className="mr-1 h-4 w-4" />
            New folder
          </Button>
        ) : (
          <form
            className="flex gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              void addFolder();
            }}
          >
            <Input
              aria-label="Folder name"
              autoFocus
              maxLength={80}
              value={newFolder}
              onChange={(event) => {
                setNewFolder(event.target.value);
              }}
            />
            <Button type="submit" size="sm">
              Create
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => {
                setNewFolder(null);
              }}
            >
              Cancel
            </Button>
          </form>
        )}
      </div>

      {chosen.length > 0 && (
        <section
          aria-label="Selected photos"
          className="sticky top-2 z-10 flex flex-wrap items-center gap-2 rounded-lg border bg-card p-3 shadow-sm"
        >
          <span className="text-sm font-medium">{chosen.length} selected</span>
          <Button
            size="sm"
            onClick={() => {
              setAttaching(chosen);
            }}
          >
            Attach to product
          </Button>
          <select
            aria-label="Move to folder"
            className={selectClass}
            value=""
            onChange={(event) => {
              const to = event.target.value;
              void changeChosen(() => ({ folder_id: to === NO_FOLDER ? null : to }), "moved");
            }}
          >
            <option value="">Move to folder…</option>
            <option value={NO_FOLDER}>No folder</option>
            {library?.folders.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
          <form
            className="flex gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              const added = newLabel.trim().toLowerCase();
              if (!added) return;
              setNewLabel("");
              void changeChosen(
                (asset) => ({ labels: [...new Set([...asset.labels, added])] }),
                "labelled",
              );
            }}
          >
            <Input
              aria-label="Add label"
              placeholder="Add label"
              className="w-32"
              value={newLabel}
              onChange={(event) => {
                setNewLabel(event.target.value);
              }}
            />
            <Button type="submit" size="sm" variant="outline">
              Add
            </Button>
          </form>
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              if (!window.confirm(`Remove ${chosen.length} from the library?`)) return;
              void changeChosen(() => ({ archived_at: new Date().toISOString() }), "removed").then(
                () => {
                  setSelected(new Set());
                },
              );
            }}
          >
            Remove
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setSelected(new Set());
            }}
          >
            Clear
          </Button>
        </section>
      )}

      {!library && !failed && (
        <p role="status" className="py-12 text-center text-sm text-muted-foreground">
          Loading photos…
        </p>
      )}
      {failed && (
        <div className="grid">
          <LoadFailed what="the photo library" onRetry={() => void load()} />
        </div>
      )}
      {library && matches.length === 0 && (
        <p className="py-12 text-center text-sm text-muted-foreground">
          {assets.length === 0
            ? "No photos yet. Add some above."
            : "No photo matches these filters."}
        </p>
      )}

      <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
        {matches.slice(0, limit).map((asset) => (
          <li
            key={asset.id}
            className={cn("card-elevated overflow-hidden", selected.has(asset.id) && "ring-2")}
          >
            <label className="relative block aspect-square cursor-pointer bg-muted">
              {asset.mime_type.startsWith("image/") ? (
                previews.has(asset.file_path) && (
                  <img
                    src={previews.get(asset.file_path)}
                    alt={asset.title}
                    loading="lazy"
                    className="h-full w-full object-contain"
                  />
                )
              ) : (
                <span className="flex h-full items-center justify-center text-sm">Video</span>
              )}
              <input
                type="checkbox"
                aria-label={`Select ${asset.title}`}
                className="absolute left-2 top-2 h-5 w-5"
                checked={selected.has(asset.id)}
                onChange={() => {
                  toggle(asset.id);
                }}
              />
            </label>
            <div className="space-y-1 p-3 text-xs">
              <p className="truncate text-sm font-medium" title={asset.title}>
                {asset.title}
              </p>
              <p className="text-muted-foreground">
                {asset.width && asset.height ? `${asset.width} × ${asset.height} · ` : ""}
                {size(asset.bytes)}
              </p>
              <p className="truncate text-muted-foreground">
                {[folderName.get(asset.folder_id ?? ""), ...asset.labels]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground">
                  {attached.has(asset.id) ? `Attached ${attached.get(asset.id)}×` : "Not attached"}
                </span>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setEditing(asset);
                  }}
                >
                  Edit
                </Button>
              </div>
            </div>
          </li>
        ))}
      </ul>
      {matches.length > limit && (
        <Button
          variant="outline"
          className="w-full"
          onClick={() => {
            setLimit(limit + SHOWN);
          }}
        >
          Show more ({matches.length - limit} left)
        </Button>
      )}

      {editing && (
        <EditDialog
          asset={editing}
          onClose={() => {
            setEditing(null);
          }}
          onSaved={() => void load()}
        />
      )}
      {attaching && (
        <AttachDialog
          assets={attaching}
          previews={previews}
          products={products}
          onClose={() => {
            setAttaching(null);
          }}
          onSent={(ids) => {
            setSelected((current) => new Set([...current].filter((id) => !ids.includes(id))));
            void load();
          }}
        />
      )}
    </div>
  );
}
