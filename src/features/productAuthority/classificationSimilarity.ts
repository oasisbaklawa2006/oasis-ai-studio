/** Duplicate / near-duplicate guard for "+ Add New" classification labels. */

export function normalizeLabel(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function singular(word: string): string {
  if (word.length > 3 && word.endsWith("ies")) return `${word.slice(0, -3)}y`;
  if (word.length > 3 && word.endsWith("es") && /(ch|sh|x|s|z)es$/.test(word))
    return word.slice(0, -2);
  if (word.length > 3 && word.endsWith("s") && !word.endsWith("ss")) return word.slice(0, -1);
  return word;
}

/** Normalised form that also folds plurals and word order. */
function similarityKey(value: string): string {
  return normalizeLabel(value).split(" ").filter(Boolean).map(singular).sort().join(" ");
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j];
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = tmp;
    }
  }
  return prev[b.length];
}

export type SimilarLabel = { label: string; kind: "exact" | "similar" };

/** Existing labels that duplicate or closely resemble `candidate` (exact first). */
export function findSimilarLabels(candidate: string, existing: readonly string[]): SimilarLabel[] {
  const norm = normalizeLabel(candidate);
  if (!norm) return [];
  const key = similarityKey(candidate);
  const out: SimilarLabel[] = [];
  for (const label of existing) {
    const n = normalizeLabel(label);
    if (!n) continue;
    if (n === norm) {
      out.push({ label, kind: "exact" });
      continue;
    }
    const k = similarityKey(label);
    const maxLen = Math.max(key.length, k.length);
    const close = maxLen >= 4 && levenshtein(key, k) <= (maxLen >= 8 ? 2 : 1);
    const contains = norm.length >= 4 && (n.includes(norm) || norm.includes(n));
    if (k === key || close || contains) out.push({ label, kind: "similar" });
  }
  return out.sort((a, b) => (a.kind === b.kind ? 0 : a.kind === "exact" ? -1 : 1));
}

/** Short uppercase code for a new rule, e.g. "Silver Tin" → "SILVERTIN" (max 10). */
export function suggestCode(label: string, taken: readonly string[]): string {
  const base = normalizeLabel(label).replace(/ /g, "").toUpperCase().slice(0, 10) || "NEW";
  const used = new Set(taken.map((c) => c.toUpperCase()));
  if (!used.has(base)) return base;
  for (let i = 2; i < 100; i++) {
    const next = `${base.slice(0, 8)}${i}`;
    if (!used.has(next)) return next;
  }
  return base;
}
