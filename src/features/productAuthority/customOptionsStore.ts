/**
 * Studio custom-options store: user-created dropdown options that must survive across products.
 *
 * Shared persistence (all staff) is the `sku_code_rules` table for category / subcategory /
 * packaging. Fields with no shared table available to Studio (product type, UOMs, ...) fall back
 * to this per-browser store — it is NOT shared between users or devices.
 */
export type CustomOption = { v: string; label: string };

const PREFIX = "oasis-studio:custom-options:";

type StorageLike = Pick<Storage, "getItem" | "setItem">;

const defaultStorage = (): StorageLike | null => {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
};

/** Options created this session, kept even when persistent storage is unavailable or full. */
const sessionOptions = new Map<string, CustomOption[]>();

export function readCustomOptions(
  field: string,
  storage: StorageLike | null = defaultStorage(),
): CustomOption[] {
  const session = sessionOptions.get(field) ?? [];
  if (!storage) return session;
  try {
    const raw = storage.getItem(PREFIX + field);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    const stored = Array.isArray(parsed)
      ? parsed.filter(
          (o): o is CustomOption =>
            !!o && typeof o.v === "string" && typeof o.label === "string" && o.v.length > 0,
        )
      : [];
    return mergeOptions(stored, session);
  } catch {
    return session;
  }
}

/** Adds (de-duplicated by value, case-insensitive) and returns the updated list. */
export function addCustomOption(
  field: string,
  option: CustomOption,
  storage: StorageLike | null = defaultStorage(),
): CustomOption[] {
  const current = readCustomOptions(field, storage);
  if (current.some((o) => o.v.toLowerCase() === option.v.toLowerCase())) return current;
  const next = [...current, option];
  sessionOptions.set(field, next);
  try {
    storage?.setItem(PREFIX + field, JSON.stringify(next));
  } catch {
    // storage unavailable (private mode / quota): the option still lives in the open session
  }
  return next;
}

/** Merge base options with custom ones, keeping base order and skipping duplicates. */
export function mergeOptions<T extends { v: string }>(
  base: readonly T[],
  extra: readonly T[],
): T[] {
  const seen = new Set(base.map((o) => o.v.toLowerCase()));
  return [...base, ...extra.filter((o) => !seen.has(o.v.toLowerCase()))];
}
