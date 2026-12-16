/**
 * Verify that an UPDATE actually changed a row. With row-level security a blocked UPDATE succeeds
 * with zero rows and no error, so UI that only checks `error` reports success for a write that
 * never happened. Chain `.select("id")` on the update and pass the result here.
 */
export const WRITE_NOT_PERSISTED_MESSAGE =
  "The change was not saved. You may not have permission, or the record no longer exists. Refresh and try again.";

type WriteResult = { data?: unknown; error?: { message: string } | null };

/** Returns an error message when the write failed or touched no rows; null when it persisted. */
export function writeFailure(result: WriteResult, minRows = 1): string | null {
  if (result.error) return result.error.message;
  const rows = Array.isArray(result.data) ? result.data.length : result.data ? 1 : 0;
  return rows >= minRows ? null : WRITE_NOT_PERSISTED_MESSAGE;
}
