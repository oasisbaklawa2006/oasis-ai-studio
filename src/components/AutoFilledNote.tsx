import { Info } from "lucide-react";
import {
  AUTO_FILLED_REVIEW_LABEL,
  describeAutoFilledDefaults,
} from "@/features/productDefaults/autoFilled";
import type { FastCreateCategoryKey } from "@/features/productDefaults/categoryDefaults";

/** Shows which preset values a category pre-fills. Presets stay editable and validated. */
export function AutoFilledNote({ categoryKey }: { categoryKey: FastCreateCategoryKey | "" }) {
  const fields = describeAutoFilledDefaults(categoryKey);
  if (fields.length === 0) return null;
  return (
    <div data-testid="auto-filled-note" className="status-warning rounded-lg p-3">
      <div className="flex items-center gap-2">
        <Info aria-hidden="true" className="h-4 w-4" />
        <span className="type-eyebrow">{AUTO_FILLED_REVIEW_LABEL}</span>
      </div>
      <dl className="type-meta mt-2 grid grid-cols-1 gap-x-6 gap-y-1 sm:grid-cols-2">
        {fields.map((f) => (
          <div key={f.field} className="flex justify-between gap-3">
            <dt>{f.label}</dt>
            <dd className="tabular-nums">{f.value}</dd>
          </div>
        ))}
      </dl>
      <p className="type-caption mt-2">
        Category presets are starting values. Confirm them against the product before saving; the
        usual validation still applies.
      </p>
    </div>
  );
}
