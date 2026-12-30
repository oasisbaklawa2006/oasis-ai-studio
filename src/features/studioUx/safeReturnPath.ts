/** The page to reopen after sign-in: only a path inside Studio, otherwise home. */
export function safeReturnPath(from: unknown): string {
  if (typeof from !== "string" || !/^\/(?![/\\])/.test(from)) return "/";
  return from === "/auth" || from.startsWith("/auth?") ? "/" : from;
}
