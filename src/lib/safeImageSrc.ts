/**
 * Allow only URL shapes that are safe to place in an <img src>: absolute http(s), blob:, inline
 * raster data URIs (not SVG), or a root-relative path. Anything else (javascript:, data:text/html,
 * malformed input) returns null so the caller can render a placeholder.
 */
export function safeImageSrc(value: string | null | undefined): string | null {
  const raw = (value ?? "").trim();
  if (!raw) return null;
  if (/^data:image\/(?:png|jpe?g|gif|webp|avif);base64,[a-z0-9+/=]+$/i.test(raw)) return raw;
  if (raw.startsWith("/") && !raw.startsWith("//")) return raw;
  try {
    const url = new URL(raw);
    return ["https:", "http:", "blob:"].includes(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}
