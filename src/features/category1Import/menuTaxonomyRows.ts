import type { StagedCategory1Row } from "./types";
import { validateCategory1Row } from "./validate";

/** Puts one HSN and GST on every row of a category that has none, and checks those rows again. */
export function withCategoryTax(
  staged: StagedCategory1Row[],
  category: string,
  hsn: string,
  gst: number,
): StagedCategory1Row[] {
  return staged.map((entry) => {
    if (entry.row.category !== category || entry.row.hsn_code) return entry;
    const row = { ...entry.row, hsn_code: hsn, gst_rate: entry.row.gst_rate ?? gst };
    const issues = [
      ...validateCategory1Row(row),
      ...entry.issues.filter((issue) => issue.code.startsWith("duplicate_")),
    ];
    return { ...entry, row, issues, canSubmit: !issues.some((i) => i.level === "error") };
  });
}
