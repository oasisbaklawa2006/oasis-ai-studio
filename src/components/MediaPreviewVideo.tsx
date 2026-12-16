import { safeImageSrc } from "@/lib/safeImageSrc";

interface MediaPreviewVideoProps {
  url: string | null | undefined;
  className: string;
}

/**
 * Render a video only for validated http(s), root-relative or blob URLs, never a raw stored string.
 * Mirrors MediaPreviewImage: unsafe, script or malformed URLs render a React-owned fallback instead.
 */
export function MediaPreviewVideo({ url, className }: MediaPreviewVideoProps) {
  const src = safeImageSrc(url);
  if (!src) {
    return (
      <div className="broken-fallback flex min-h-16 h-full items-center justify-center p-2 text-center text-[10px] text-muted-foreground">
        Video unavailable
      </div>
    );
  }
  return (
    <video src={src} className={className} controls>
      <track kind="captions" />
    </video>
  );
}
