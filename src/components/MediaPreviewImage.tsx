import { ImageOff } from "lucide-react";
import { useState } from "react";
import { safeImageSrc } from "@/lib/safeImageSrc";

interface MediaPreviewImageProps {
  url: string | null | undefined;
  alt: string;
  className: string;
}

function UnavailableImage() {
  return (
    <div className="broken-fallback flex min-h-16 h-full flex-col items-center justify-center text-[10px] text-muted-foreground p-2 text-center">
      <ImageOff size={24} aria-hidden="true" />
      <div className="mt-1">Image failed to load</div>
    </div>
  );
}

function ImageWithFallback({
  src,
  alt,
  className,
}: {
  src: string;
  alt: string;
  className: string;
}) {
  const [failed, setFailed] = useState(false);
  if (failed) return <UnavailableImage />;
  return (
    <img
      src={src}
      alt={alt}
      className={className}
      onError={() => {
        setFailed(true);
      }}
    />
  );
}

/** Render only validated image URLs and a React-owned fallback, never HTML strings. */
export function MediaPreviewImage({ url, alt, className }: MediaPreviewImageProps) {
  const src = safeImageSrc(url);
  if (!src) return <UnavailableImage />;
  return <ImageWithFallback key={src} src={src} alt={alt} className={className} />;
}
