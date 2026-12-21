/**
 * Validate image URL schemes and encode HTML delimiters in the normalized URL.
 * Never return the unvalidated input, HTML, script schemes or SVG data.
 */
const UNSAFE_URL_CHARS = /[\s"<>\\]/;
const DATA_IMAGE = /^data:image\/(png|jpe?g|gif|webp|avif);base64,([a-z0-9+/=]+)$/i;
const BLOB_IMAGE = /^blob:(https?:\/\/[^\s"<>\\]+|null\/[^\s"<>\\]+)$/i;

// URL percent-encoding preserves query separators and existing signed URL escapes.
function encodeImageUrl(url: string): string {
  return url.replace(/</g, "%3C").replace(/>/g, "%3E").replace(/"/g, "%22");
}

function normalizeImageUrl(value: string): string | null {
  const data = DATA_IMAGE.exec(value);
  if (data) return `data:image/${data[1].toLowerCase()};base64,${data[2]}`;
  const blob = BLOB_IMAGE.exec(value);
  if (blob) return new URL(`blob:${blob[1]}`).href;
  // Browsers encode literal spaces in HTTP(S) paths and queries. Keep other
  // whitespace and HTML delimiters rejected before parsing.
  const normalizedValue = /^https?:\/\//i.test(value) ? value.replace(/ /g, "%20") : value;
  if (UNSAFE_URL_CHARS.test(normalizedValue)) return null;
  const lower = normalizedValue.toLowerCase();
  const absolute = lower.startsWith("https://") || lower.startsWith("http://");
  const relative = normalizedValue.startsWith("/") && !normalizedValue.startsWith("//");
  if (!absolute && !relative) return null;
  const parsed = absolute
    ? new URL(normalizedValue)
    : new URL(normalizedValue, window.location.origin);
  return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.href : null;
}

export function safeImageSrc(value: string | null | undefined): string | null {
  try {
    const normalized = normalizeImageUrl((value ?? "").trim());
    return normalized === null ? null : encodeImageUrl(normalized);
  } catch {
    return null;
  }
}
