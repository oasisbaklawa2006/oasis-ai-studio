/**
 * Normalize permitted image sources into freshly constructed URL strings.
 * Never pass unchecked HTML, script schemes, protocol-relative URLs or SVG data to img.src.
 */
const HTTP_IMAGE = /^(?:https?:\/\/|\/(?!\/))[^\s"<>\\]*$/i;
const DATA_IMAGE = /^data:image\/(png|jpe?g|gif|webp|avif);base64,([a-z0-9+/=]+)$/i;
const BLOB_IMAGE = /^blob:(https?:\/\/[^\s"<>\\]+|null\/[^\s"<>\\]+)$/i;

export function safeImageSrc(value: string | null | undefined): string | null {
  const trimmed = (value ?? "").trim();
  const data = DATA_IMAGE.exec(trimmed);
  if (data) return `data:image/${data[1].toLowerCase()};base64,${data[2]}`;
  const blob = BLOB_IMAGE.exec(trimmed);
  if (blob) {
    try {
      const parsed = new URL(`blob:${blob[1]}`);
      return parsed.protocol === "blob:" ? parsed.href : null;
    } catch {
      return null;
    }
  }
  if (!HTTP_IMAGE.test(trimmed)) return null;
  try {
    const parsed = new URL(trimmed, window.location.origin);
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.href : null;
  } catch {
    return null;
  }
}
