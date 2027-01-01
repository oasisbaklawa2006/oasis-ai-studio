import { Images, Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  fileFromLibrary,
  type Library,
  type LibraryAsset,
  loadLibrary,
  recordUse,
  signPaths,
  useMediaLibraryAvailable,
} from "./library";

const SHOWN = 60;

interface Props {
  productId: string;
  /** What the photo will be used as, for the library's own note. */
  mediaType: string;
  /** Hands the chosen photo to the screen's normal upload. True once it was accepted. */
  onPicked: (file: File) => Promise<boolean>;
  disabled?: boolean;
  label?: string;
  size?: "sm" | "default";
  className?: string;
}

/** "From Media Library" beside the gallery and camera buttons. Hidden when there is no library. */
export function FromLibrary({
  productId,
  mediaType,
  onPicked,
  disabled,
  label = "From Media Library",
  size = "default",
  className = "w-full",
}: Props) {
  const available = useMediaLibraryAvailable();
  const [open, setOpen] = useState(false);
  if (!available) return null;
  return (
    <>
      <Button
        type="button"
        variant="outline"
        size={size}
        className={className}
        disabled={disabled}
        onClick={() => {
          setOpen(true);
        }}
      >
        <Images className="mr-2 h-4 w-4" />
        {label}
      </Button>
      {open && (
        <Picker
          onClose={() => {
            setOpen(false);
          }}
          onChoose={async (asset) => {
            const accepted = await onPicked(await fileFromLibrary(asset));
            if (accepted && productId) await recordUse(asset.id, productId, mediaType);
          }}
        />
      )}
    </>
  );
}

function Picker({
  onClose,
  onChoose,
}: {
  onClose: () => void;
  onChoose: (asset: LibraryAsset) => Promise<void>;
}) {
  const [library, setLibrary] = useState<Library | null>(null);
  const [pictures, setPictures] = useState<Map<string, string>>(new Map());
  const [search, setSearch] = useState("");
  const [folder, setFolder] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    loadLibrary()
      .then((found) => {
        if (current) setLibrary(found);
      })
      .catch(() => {
        if (current) setProblem("The Media Library could not be opened. Close this and try again.");
      });
    return () => {
      current = false;
    };
  }, []);

  const needle = search.trim().toLowerCase();
  const matching = (library?.assets ?? []).filter(
    (asset) =>
      asset.mime_type.startsWith("image/") &&
      (!folder || asset.folder_id === folder) &&
      (!needle || [asset.title, ...asset.labels].join(" ").toLowerCase().includes(needle)),
  );
  const shown = matching.slice(0, SHOWN);
  const wanted = shown.map((asset) => asset.file_path).join("\n");

  useEffect(() => {
    if (!wanted) return;
    let current = true;
    signPaths(wanted.split("\n"))
      .then((signed) => {
        if (current) setPictures(signed);
      })
      .catch(() => {
        if (current) setProblem("The photos could not be shown. Close this and try again.");
      });
    return () => {
      current = false;
    };
  }, [wanted]);

  const choose = async (asset: LibraryAsset) => {
    setBusy(asset.id);
    try {
      await onChoose(asset);
      onClose();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not use that photo");
      setBusy(null);
    }
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      <DialogContent className="max-h-[92dvh] w-[calc(100%_-_2rem)] max-w-3xl overflow-y-auto rounded-lg sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Choose from the Media Library</DialogTitle>
        </DialogHeader>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Input
            aria-label="Search the library"
            placeholder="Search name or label"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
            }}
          />
          <select
            aria-label="Library folder"
            className="h-10 rounded-md border bg-background px-3 text-sm"
            value={folder}
            onChange={(event) => {
              setFolder(event.target.value);
            }}
          >
            <option value="">All folders</option>
            {library?.folders.map((one) => (
              <option key={one.id} value={one.id}>
                {one.name}
              </option>
            ))}
          </select>
        </div>
        {problem && (
          <p role="alert" className="text-sm text-destructive">
            {problem}
          </p>
        )}
        {!library && !problem && (
          <p role="status" className="py-8 text-center text-sm text-muted-foreground">
            Opening the library…
          </p>
        )}
        {library && matching.length === 0 && (
          <p className="py-8 text-center text-sm text-muted-foreground">
            No photos here. Add some on the Media Library page.
          </p>
        )}
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {shown.map((asset) => (
            <li key={asset.id}>
              <button
                type="button"
                aria-label={`Use ${asset.title}`}
                disabled={Boolean(busy)}
                className="relative block w-full overflow-hidden rounded-md border text-left hover:ring-2 hover:ring-ring disabled:opacity-60"
                onClick={() => {
                  void choose(asset);
                }}
              >
                <img
                  src={pictures.get(asset.file_path)}
                  alt=""
                  loading="lazy"
                  className="aspect-square w-full bg-muted object-cover"
                />
                <span className="block truncate px-2 py-1 text-xs">{asset.title}</span>
                {busy === asset.id && (
                  <Loader2 className="absolute left-1/2 top-1/3 h-6 w-6 -translate-x-1/2 animate-spin" />
                )}
              </button>
            </li>
          ))}
        </ul>
        {matching.length > SHOWN && (
          <p className="text-xs text-muted-foreground">
            Showing the newest {SHOWN}. Search or pick a folder to find the rest.
          </p>
        )}
      </DialogContent>
    </Dialog>
  );
}
