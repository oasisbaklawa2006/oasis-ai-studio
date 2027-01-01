/** What staff read when a request fails. The technical message stays out of the screen. */
export function plainError(error: unknown): string {
  const message =
    typeof error === "string"
      ? error
      : typeof error === "object" && error !== null && "message" in error
        ? String(error.message)
        : "";
  if (/failed to fetch|network|offline|load failed|timed? ?out/i.test(message))
    return "Check your connection and try again.";
  if (/permission denied|not authori[sz]ed|forbidden|row-level security/i.test(message))
    return "Your account is not allowed to do this.";
  if (/jwt|session (has )?expired/i.test(message)) return "Your sign-in has ended. Sign in again.";
  return "The server did not complete this. Try again.";
}
