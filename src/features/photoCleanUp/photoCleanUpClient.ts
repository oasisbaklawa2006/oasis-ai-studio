import { supabase } from "@/integrations/supabase/client";

/**
 * AI clean-up of one real product photo, done by Core's `product-photo-ai` function. The function saves nothing: the person
 * compares both photos and submits the result through the normal private staging and media review.
 */
export const PHOTO_CLEAN_UPS = [
  { key: "lighting_balance", label: "Even lighting" },
  { key: "background_cleanup", label: "Tidy background" },
  { key: "noise_reduction", label: "Less grain" },
  { key: "color_cast_correction", label: "Fix colour cast" },
  { key: "exposure_normalization", label: "Fix too dark or too bright" },
] as const;
export type PhotoCleanUpKey = (typeof PHOTO_CLEAN_UPS)[number]["key"];

/** Recorded on the submission, so a reviewer knows that AI edited the photo. */
export const AI_CLEAN_UP_SOURCE = "ai_photo_cleanup";

const EXTENSIONS = new Map([
  ["image/jpeg", "jpg"],
  ["image/png", "png"],
  ["image/webp", "webp"],
]);
const MAX_BYTES = 10 * 1024 * 1024;
const TIMEOUT_MS = 100_000;

export type PhotoCleanUpResult = { ok: true; file: File } | { ok: false; reason: string };

export function isPhotoCleanUpEnabled(): boolean {
  return import.meta.env.VITE_PRODUCT_PHOTO_AI_ENABLED === "true";
}

function describeStatus(status: number, providerStatus?: number): string {
  if (status === 401 || status === 403)
    return "Your account does not have AI access, or your sign-in has expired.";
  if (status === 429) return "The photo clean-up limit is reached. Try again later.";
  if (status === 503) return "Photo clean-up is not switched on, or is unavailable.";
  const original = "You can still upload the original.";
  if (providerStatus === 429)
    return `Google refused: the AI account has no quota or billing for this model (error 429). ${original}`;
  if (providerStatus && providerStatus !== 200)
    return `Google's image service refused the photo (error ${providerStatus}). ${original}`;
  return `The photo could not be cleaned up. ${original}`;
}

async function providerStatusOf(response: Response): Promise<number | undefined> {
  const payload: unknown = await response.json().catch(() => null);
  if (!payload || typeof payload !== "object") return undefined;
  const { providerStatus } = payload as Record<string, unknown>;
  return typeof providerStatus === "number" ? providerStatus : undefined;
}

function toBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => {
      reject(new Error("The photo could not be read"));
    };
    // A data URL is "data:<type>;base64,<content>".
    reader.onload = () => {
      resolve(String(reader.result).split(",")[1] ?? "");
    };
    reader.readAsDataURL(file);
  });
}

function readPhoto(payload: unknown, originalName: string): File | null {
  if (!payload || typeof payload !== "object") return null;
  const { mimeType, imageBase64 } = payload as Record<string, unknown>;
  const extension = typeof mimeType === "string" ? EXTENSIONS.get(mimeType) : undefined;
  if (!extension || typeof mimeType !== "string" || typeof imageBase64 !== "string" || !imageBase64)
    return null;
  try {
    const bytes = Uint8Array.from(atob(imageBase64), (character) => character.charCodeAt(0));
    const name = originalName.replace(/\.[^.]*$/, "") || "photo";
    return new File([bytes], `ai-clean-${name}.${extension}`, { type: mimeType });
  } catch {
    return null;
  }
}

export async function requestPhotoCleanUp(
  photo: File,
  productId: string,
  operations: readonly PhotoCleanUpKey[],
): Promise<PhotoCleanUpResult> {
  if (!EXTENSIONS.has(photo.type) || photo.size > MAX_BYTES) {
    return { ok: false, reason: "Use a JPG, PNG or WebP photo of up to 10 MB." };
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => {
    controller.abort();
  }, TIMEOUT_MS);
  try {
    const { data, error } = await supabase.auth.getSession();
    if (error || !data.session) return { ok: false, reason: describeStatus(401) };
    const response = await fetch(
      `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/product-photo-ai`,
      {
        method: "POST",
        signal: controller.signal,
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${data.session.access_token}`,
          apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
        },
        body: JSON.stringify({ productId, operations, imageBase64: await toBase64(photo) }),
      },
    );
    if (!response.ok) {
      const providerStatus = await providerStatusOf(response);
      return { ok: false, reason: describeStatus(response.status, providerStatus) };
    }
    const file = readPhoto(await response.json(), photo.name);
    return file ? { ok: true, file } : { ok: false, reason: describeStatus(502) };
  } catch {
    return {
      ok: false,
      reason: "No answer from photo clean-up. Check your connection before trying again.",
    };
  } finally {
    clearTimeout(timeout);
  }
}
