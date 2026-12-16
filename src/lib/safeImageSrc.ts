/**
 * Allow only URL shapes that are safe to place in an <img src>: absolute http(s), blob:, inline
 * raster data URIs (not SVG), or a root-relative path. Anything else (javascript:, data:text/html,
 * malformed input) returns null so the caller can render a placeholder.
 */
const SAFE_IMAGE_URL =
  /^(?:https?:\/\/[^\s"'<>]+|blob:[^\s"'<>]+|\/(?!\/)[^\s"'<>]*|data:image\/(?:png|jpe?g|gif|webp|avif);base64,[a-z0-9+/=]+)$/i;

export function safeImageSrc(value: string | null | undefined): string | null {
  const raw = (value ?? "").trim();
  if (SAFE_IMAGE_URL.test(raw)) return raw;
  return null;
}
