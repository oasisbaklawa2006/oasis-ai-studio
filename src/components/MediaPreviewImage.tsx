import { ImageOff } from "lucide-react";
import { useState } from "react";
import { safeImageSrc } from "@/lib/safeImageSrc";

interface MediaPreviewImageProps {
  url: string | null | undefined;
  alt: string;
  className: string;
  loading?: "lazy" | "eager";
  compact?: boolean;
}

function UnavailableImage({ compact = false }: { compact?: boolean }) {
  return (
    <div
      role="img"
      aria-label="Image failed to load"
      className={
        compact
          ? "broken-fallback flex h-full w-full min-h-0 items-center justify-center text-muted-foreground"
          : "broken-fallback flex min-h-16 h-full flex-col items-center justify-center text-[10px] text-muted-foreground p-2 text-center"
      }
    >
      <ImageOff size={compact ? 16 : 24} aria-hidden="true" />
      {!compact && <div className="mt-1">Image failed to load</div>}
    </div>
  );
}

function ImageWithFallback({
  src,
  alt,
  className,
  loading,
  compact,
}: {
  src: string;
  alt: string;
  className: string;
  loading?: "lazy" | "eager";
  compact?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  if (failed) return <UnavailableImage compact={compact} />;
  return (
    <img
      src={src}
      alt={alt}
      className={className}
      loading={loading}
      onError={() => {
        setFailed(true);
      }}
    />
  );
}

/** Render only validated image URLs and a React-owned fallback, never HTML strings. */
export function MediaPreviewImage({
  url,
  alt,
  className,
  loading,
  compact,
}: MediaPreviewImageProps) {
  const src = safeImageSrc(url);
  if (!src) return <UnavailableImage compact={compact} />;
  return (
    <ImageWithFallback
      key={src}
      src={src}
      alt={alt}
      className={className}
      loading={loading}
      compact={compact}
    />
  );
}
