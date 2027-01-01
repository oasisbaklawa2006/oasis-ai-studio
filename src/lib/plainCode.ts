/** A stored value such as `pending_review`, written as words for a staff screen. */
export function plainCode(value: string | null | undefined): string {
  if (!value) return "—";
  const words = value.replace(/_/g, " ").toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}
