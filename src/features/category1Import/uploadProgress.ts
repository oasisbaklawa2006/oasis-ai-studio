import type { ParseFileResult, StagedCategory1Row } from "./types";

/** Kept for this browser tab only, so a reload does not throw away a half-sent menu. */
const KEY = "studio.menuUpload";

export type UploadProgress = {
  parsed: ParseFileResult;
  staged: StagedCategory1Row[];
  sent: number[];
};

export function saveUploadProgress(
  parsed: ParseFileResult,
  staged: StagedCategory1Row[],
  sent: ReadonlySet<number>,
): void {
  const progress: UploadProgress = { parsed: { ...parsed, rawRows: [] }, staged, sent: [...sent] };
  try {
    sessionStorage.setItem(KEY, JSON.stringify(progress));
  } catch {
    // Too large or storage blocked: an older copy must not come back in its place.
    clearUploadProgress();
  }
}

export function loadUploadProgress(): UploadProgress | null {
  try {
    const value: unknown = JSON.parse(sessionStorage.getItem(KEY) ?? "null");
    const progress = value as Partial<UploadProgress> | null;
    if (!progress?.parsed || !Array.isArray(progress.staged) || !Array.isArray(progress.sent))
      return null;
    return progress as UploadProgress;
  } catch {
    return null;
  }
}

export function clearUploadProgress(): void {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // Storage blocked: there is nothing to clear.
  }
}
