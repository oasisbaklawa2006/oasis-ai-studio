type Current = {
  studio_status: string;
  profile_keys: string[];
  overrides: Record<string, boolean>;
};
type Next = { status: string; profiles: string[]; overrides: Record<string, boolean> };

const word = (value: boolean | undefined) =>
  value === undefined ? "inherit" : value ? "allow" : "deny";

/** Plain before-and-after lines for a rights change, for the person to confirm. */
export function describeAccessChange(before: Current, after: Next): string[] {
  const lines: string[] = [];
  const plain = (value: string) => value.replaceAll("_", " ");
  if (before.studio_status !== after.status)
    lines.push(`Status: ${plain(before.studio_status)} → ${plain(after.status)}`);
  for (const role of after.profiles)
    if (!before.profile_keys.includes(role)) lines.push(`Add role: ${plain(role)}`);
  for (const role of before.profile_keys)
    if (!after.profiles.includes(role)) lines.push(`Remove role: ${plain(role)}`);
  const had = new Map(Object.entries(before.overrides));
  const has = new Map(Object.entries(after.overrides));
  const keys = new Set([...Object.keys(before.overrides), ...Object.keys(after.overrides)]);
  for (const key of keys) {
    const was = word(had.get(key));
    const now = word(has.get(key));
    if (was !== now) lines.push(`${key.replace("ai_studio.", "")}: ${was} → ${now}`);
  }
  return lines;
}
