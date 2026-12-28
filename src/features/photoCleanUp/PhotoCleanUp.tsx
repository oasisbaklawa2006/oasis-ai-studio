import { Loader2, Sparkles } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { useAiUsePermission } from "@/features/studioAccess/useAiUsePermission";
import { PHOTO_CLEAN_UPS, type PhotoCleanUpKey, requestPhotoCleanUp } from "./photoCleanUpClient";

interface Props {
  photo: File;
  photoUrl: string;
  productId: string;
  disabled: boolean;
  onUse: (cleaned: File) => void;
}

/** Cleans up the chosen photo with AI. The result can be submitted only after the person compared both photos. */
export function PhotoCleanUp({ photo, photoUrl, productId, disabled, onUse }: Props) {
  const allowed = useAiUsePermission() === true;
  const [operations, setOperations] = useState<PhotoCleanUpKey[]>(["lighting_balance"]);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cleaned, setCleaned] = useState<{ file: File; url: string } | null>(null);
  const [compared, setCompared] = useState(false);
  const current = useRef(0);

  // An answer for an earlier photo or product must never be shown as this one's.
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new photo or product starts over
  useEffect(() => {
    current.current += 1;
    setWorking(false);
    setError(null);
    setCleaned(null);
    setCompared(false);
    return () => {
      current.current += 1;
    };
  }, [photo, productId]);

  useEffect(() => {
    const url = cleaned?.url;
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [cleaned]);

  if (!allowed) return null;

  const cleanUp = async () => {
    const request = ++current.current;
    setWorking(true);
    setError(null);
    setCleaned(null);
    setCompared(false);
    const result = await requestPhotoCleanUp(photo, productId, operations);
    if (request !== current.current) return;
    setWorking(false);
    if (result.ok === false) setError(result.reason);
    else setCleaned({ file: result.file, url: URL.createObjectURL(result.file) });
  };

  const locked = disabled || working;
  return (
    <fieldset className="space-y-2 rounded-md border p-3 text-sm" disabled={locked}>
      <legend className="px-1 text-xs font-medium">Clean up with AI</legend>
      <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
        {PHOTO_CLEAN_UPS.map(({ key, label }) => (
          <label key={key} className="flex min-h-8 items-center gap-2">
            <input
              type="checkbox"
              checked={operations.includes(key)}
              onChange={(event) => {
                const { checked } = event.target;
                setOperations((selected) =>
                  checked ? [...selected, key] : selected.filter((item) => item !== key),
                );
              }}
            />
            {label}
          </label>
        ))}
      </div>
      <Button
        type="button"
        variant="outline"
        className="w-full"
        disabled={locked || !productId || operations.length === 0}
        onClick={() => void cleanUp()}
      >
        {working ? (
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        ) : (
          <Sparkles className="mr-2 h-4 w-4" />
        )}
        {working ? "Cleaning up… this can take a minute" : "Clean up with AI"}
      </Button>
      {!productId && <p className="text-xs text-muted-foreground">Select a product first.</p>}
      {error && (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
      {cleaned && (
        <div className="space-y-2">
          <div className="grid grid-cols-2 gap-2 text-xs">
            <figure>
              <img src={photoUrl} alt="Original" className="w-full rounded-md object-contain" />
              <figcaption>Original</figcaption>
            </figure>
            <figure>
              <img
                src={cleaned.url}
                alt="Cleaned up with AI"
                className="w-full rounded-md object-contain"
              />
              <figcaption>Cleaned up with AI</figcaption>
            </figure>
          </div>
          <label className="flex items-start gap-2 text-xs">
            <input
              type="checkbox"
              name="compared"
              checked={compared}
              onChange={(event) => {
                setCompared(event.target.checked);
              }}
            />
            I compared both photos. The pieces, colours, packaging, text and logo are the same.
          </label>
          <Button
            type="button"
            className="w-full"
            disabled={locked || !compared}
            onClick={() => {
              onUse(cleaned.file);
            }}
          >
            Submit cleaned photo
          </Button>
          <p className="text-xs text-muted-foreground">
            The original is submitted with it, so the reviewer can compare them too.
          </p>
        </div>
      )}
    </fieldset>
  );
}
