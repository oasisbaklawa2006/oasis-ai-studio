/** Reading and writing the private photo library (Core `studio_media_library_v1`). */
import type { SupabaseClient } from "@supabase/supabase-js";
import { useEffect, useState } from "react";
import {
  buildStagingMediaPath,
  submitMediaCatalogueDraft,
  uploadMediaFileToStorage,
} from "@/features/catalogueDrafts/mediaDraftBoundary";
import { supabase } from "@/integrations/supabase/client";
import { convertToWebp, type ImageEdit } from "./convertImage";

const LIBRARY_BUCKET = "media-library" as const;
export const LIBRARY_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/avif"];
export const LIBRARY_VIDEO_TYPES = ["video/mp4"];
const MAX_BYTES = 52_428_800;
const SIGNED_FOR_SECONDS = 3600;
const PAGE = 1000;

type LibraryFolder = { id: string; name: string };
type LibraryUse = { asset_id: string; product_id: string; media_type: string };
export type LibraryAsset = {
  id: string;
  folder_id: string | null;
  title: string;
  labels: string[];
  original_path: string;
  file_path: string;
  mime_type: string;
  width: number | null;
  height: number | null;
  bytes: number;
  original_bytes: number;
  content_sha256: string;
  derived_from: string | null;
  created_at: string;
};

export type Library = {
  assets: LibraryAsset[];
  folders: LibraryFolder[];
  uses: LibraryUse[];
};

// The library tables are newer than the generated database types.
const db = () => supabase as unknown as SupabaseClient;
const files = () => supabase.storage.from(LIBRARY_BUCKET);

/** The database does not have the library yet, so the screen stays as it was. */
export function libraryMissing(error: { code?: string; message?: string } | null): boolean {
  return (
    error?.code === "42P01" ||
    error?.code === "PGRST205" ||
    /media_library_\w+.*(does not exist|schema cache)/i.test(error?.message ?? "")
  );
}

function everyRow<T>(table: string, columns: string, order: string, rows: T[] = []): Promise<T[]> {
  let query = db().from(table).select(columns);
  if (table === "media_library_assets") query = query.is("archived_at", null);
  const page = query
    .order(order, { ascending: order !== "created_at" })
    .range(rows.length, rows.length + PAGE - 1);
  return Promise.resolve(page).then(({ data, error }) => {
    if (error) throw error;
    const found = (data ?? []) as T[];
    const all = [...rows, ...found];
    return found.length < PAGE ? all : everyRow<T>(table, columns, order, all);
  });
}

export async function loadLibrary(): Promise<Library> {
  const [assets, folders, uses] = await Promise.all([
    everyRow<LibraryAsset>("media_library_assets", "*", "created_at"),
    everyRow<LibraryFolder>("media_library_folders", "id,name", "name"),
    everyRow<LibraryUse>("media_library_uses", "asset_id,product_id,media_type", "id"),
  ]);
  return { assets, folders, uses };
}

/** Private files are shown through short-lived signed addresses. */
export async function signPaths(paths: string[]): Promise<Map<string, string>> {
  const signed = new Map<string, string>();
  for (let from = 0; from < paths.length; from += 200) {
    const { data, error } = await files().createSignedUrls(
      paths.slice(from, from + 200),
      SIGNED_FOR_SECONDS,
    );
    if (error) throw error;
    for (const item of data ?? []) {
      if (item.path && item.signedUrl) signed.set(item.path, item.signedUrl);
    }
  }
  return signed;
}

export async function sha256(blob: Blob): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", await blob.arrayBuffer());
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

const EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/avif": "avif",
  "video/mp4": "mp4",
};

const titleFromName = (name: string) =>
  name
    .replace(/\.[^.]*$/, "")
    .trim()
    .slice(0, 200) || "Photo";

export function refusal(file: File): string | null {
  if (file.size === 0) return `"${file.name}" is empty. Choose it again.`;
  if (file.size > MAX_BYTES) return `"${file.name}" is larger than 50 MB.`;
  if (![...LIBRARY_IMAGE_TYPES, ...LIBRARY_VIDEO_TYPES].includes(file.type)) {
    return `"${file.name}" is not a JPG, PNG, WebP, AVIF or MP4 file.`;
  }
  return null;
}

async function put(path: string, blob: Blob) {
  const { error } = await files().upload(path, blob, {
    upsert: false,
    contentType: blob.type,
    cacheControl: "3600",
  });
  if (error) throw new Error(error.message);
}

type NewRecord = Pick<
  LibraryAsset,
  | "id"
  | "folder_id"
  | "title"
  | "labels"
  | "original_path"
  | "file_path"
  | "mime_type"
  | "width"
  | "height"
  | "bytes"
  | "original_bytes"
  | "content_sha256"
  | "derived_from"
>;

/** Stores the files, then the record. Files are removed again if anything after them fails. */
async function store(record: NewRecord, uploads: [string, Blob][]) {
  const stored: string[] = [];
  try {
    for (const [path, blob] of uploads) {
      await put(path, blob);
      stored.push(path);
    }
    const { error } = await db().from("media_library_assets").insert(record);
    if (error) throw new Error(error.message);
  } catch (error) {
    if (stored.length > 0) await files().remove(stored);
    throw error;
  }
}

export async function addToLibrary(
  file: File,
  options: { folderId: string | null; lossless: boolean; title?: string; labels?: string[] },
): Promise<void> {
  const id = crypto.randomUUID();
  const original = `library/${id}/original.${EXTENSIONS[file.type]}`;
  const video = LIBRARY_VIDEO_TYPES.includes(file.type);
  const light = video ? null : await convertToWebp(file, { lossless: options.lossless });
  const copy = light ? `library/${id}/file.webp` : original;
  const uploads: [string, Blob][] = [[original, file]];
  if (light) uploads.push([copy, light.blob]);
  await store(
    {
      id,
      folder_id: options.folderId,
      title: options.title?.slice(0, 200) || titleFromName(file.name),
      labels: options.labels ?? [],
      original_path: original,
      file_path: copy,
      mime_type: light ? "image/webp" : file.type,
      width: light?.width ?? null,
      height: light?.height ?? null,
      bytes: light?.blob.size ?? file.size,
      original_bytes: file.size,
      content_sha256: await sha256(file),
      derived_from: null,
    },
    uploads,
  );
}

async function download(path: string): Promise<Blob> {
  const { data, error } = await files().download(path);
  if (error || !data) throw new Error(error?.message ?? "The photo could not be opened.");
  return data;
}

/** Edits start from the untouched upload and are saved as a new photo. */
export async function saveEditedCopy(
  source: LibraryAsset,
  edit: ImageEdit,
  title: string,
  lossless = false,
): Promise<void> {
  const original = await download(source.original_path);
  const light = await convertToWebp(original, { ...edit, lossless });
  const id = crypto.randomUUID();
  const path = `library/${id}/file.webp`;
  await store(
    {
      id,
      folder_id: source.folder_id,
      title,
      labels: source.labels,
      original_path: path,
      file_path: path,
      mime_type: "image/webp",
      width: light.width,
      height: light.height,
      bytes: light.blob.size,
      original_bytes: light.blob.size,
      content_sha256: await sha256(light.blob),
      derived_from: source.id,
    },
    [[path, light.blob]],
  );
}

export const originalOf = (asset: LibraryAsset) => download(asset.original_path);

export async function updateAsset(
  id: string,
  change: Partial<Pick<LibraryAsset, "folder_id" | "title" | "labels">> & { archived_at?: string },
) {
  const { data, error } = await db()
    .from("media_library_assets")
    .update(change)
    .eq("id", id)
    .select("id");
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error("That photo was not changed. Reload and try again.");
}

export async function createFolder(name: string): Promise<string> {
  const { data, error } = await db()
    .from("media_library_folders")
    .insert({ name: name.trim() })
    .select("id")
    .single();
  if (error) {
    throw new Error(
      error.code === "23505" ? "A folder with that name already exists." : error.message,
    );
  }
  return (data as { id: string }).id;
}

/**
 * Sends a library photo to a product for review. The photo is copied into the private review
 * area under the signed-in person's name, exactly like a direct upload.
 */
export async function attachToProduct(
  asset: LibraryAsset,
  productId: string,
  type: string,
): Promise<void> {
  const file = await fileFromLibrary(asset);
  const path = buildStagingMediaPath(productId, file.name);
  const uploaded = await uploadMediaFileToStorage(path, file);
  if (uploaded.error) throw uploaded.error;
  const draft = await submitMediaCatalogueDraft(
    "create",
    {
      productId,
      operationIntent: "create",
      fileUrl: null,
      storagePath: path,
      type,
      angle: "front",
      altText: asset.title,
      status: "raw",
      source: "media_library",
      requestedHero: type === "hero_image",
    },
    null,
  );
  if (!draft.ok) throw new Error(draft.message);
  await recordUse(asset.id, productId, type, draft.draftId);
}

/** The library's own note of where a photo went. The photo itself is already on its way. */
export async function recordUse(
  assetId: string,
  productId: string,
  type: string,
  draftId?: string | null,
): Promise<void> {
  const { error } = await db()
    .from("media_library_uses")
    .insert({
      asset_id: assetId,
      product_id: productId,
      draft_id: draftId ?? null,
      media_type: type,
    });
  if (error) console.warn("Library attachment note was not saved:", error.message);
}

/** A library photo as a file, ready for any screen's normal upload. */
export async function fileFromLibrary(asset: LibraryAsset): Promise<File> {
  const blob = await download(asset.file_path);
  const extension = asset.file_path.split(".").pop() ?? "webp";
  const name = `${asset.title.slice(0, 60)}-${asset.id.slice(0, 8)}.${extension}`;
  return new File([blob], name, { type: asset.mime_type });
}

/** False until the database confirms this person has a photo library. */
export function useMediaLibraryAvailable(): boolean | null {
  const [available, setAvailable] = useState<boolean | null>(null);
  useEffect(() => {
    let current = true;
    // Started inside a promise so that a client without `rpc` reads as "no library".
    void Promise.resolve()
      .then(() => supabase.rpc("can_use_media_library_v1" as never))
      .then(
        ({ data, error }) => {
          if (current) setAvailable(!libraryMissing(error) && !error && (data as unknown) === true);
        },
        () => {
          if (current) setAvailable(false);
        },
      );
    return () => {
      current = false;
    };
  }, []);
  return available;
}
