import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import {
  createPrivateMediaPreview,
  PRIVATE_PREVIEW_TTL_SECONDS,
} from "@/features/mediaWorkspace/privateMediaPreview";

type Props = {
  draftId: string;
  payload: Record<string, unknown>;
};

function Preview({ draftId, payload }: Props) {
  const [url, setUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const generation = useRef(0);
  const lock = useRef(false);
  const expires = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      generation.current += 1;
      if (expires.current !== null) clearTimeout(expires.current);
    };
  }, []);

  const load = async () => {
    if (lock.current) return;
    lock.current = true;
    const request = ++generation.current;
    if (expires.current !== null) clearTimeout(expires.current);
    setLoading(true);
    setUrl(null);
    setError(null);
    const started = Date.now();
    try {
      const signedUrl = await createPrivateMediaPreview(draftId, payload);
      if (generation.current !== request) return;
      const remaining = PRIVATE_PREVIEW_TTL_SECONDS * 1000 - (Date.now() - started);
      if (remaining <= 0) throw new Error("Preview expired. Request a new preview.");
      setUrl(signedUrl);
      expires.current = setTimeout(() => {
        if (generation.current === request) setUrl(null);
      }, remaining);
    } catch {
      if (generation.current === request) {
        setError("Private preview could not be verified. Refresh the draft before review.");
      }
    } finally {
      lock.current = false;
      if (generation.current === request) setLoading(false);
    }
  };

  const path = String(payload.storage_path ?? payload.storagePath ?? "").toLowerCase();
  const isImage = /\.(jpg|jpeg|png|webp|gif|avif)$/.test(path);
  return (
    <div className="space-y-2 rounded-lg border border-dashed p-3">
      <Button type="button" size="sm" variant="outline" onClick={load} disabled={loading}>
        {loading ? "Verifying preview…" : url ? "Refresh private preview" : "View private preview"}
      </Button>
      {error && (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
      {url &&
        (isImage ? (
          <img
            src={url}
            alt="Private submitted product photo"
            referrerPolicy="no-referrer"
            className="max-h-64 max-w-full rounded object-contain"
          />
        ) : (
          <a href={url} target="_blank" rel="noopener noreferrer" className="text-sm underline">
            Open private media preview
          </a>
        ))}
      <p className="text-xs text-muted-foreground">Private preview expires after one minute.</p>
    </div>
  );
}

export function PrivateMediaPreview(props: Props) {
  const { user } = useAuth();
  if (!user) return null;
  const key = `${user.id}:${props.draftId}:${String(props.payload.storage_path ?? props.payload.storagePath)}`;
  return <Preview key={key} {...props} />;
}
