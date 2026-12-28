import { Check, Pencil, Sparkles } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type SuggestionFieldProps = {
  label: string;
  hint?: string;
  suggested?: boolean;
  accepted?: boolean;
  editing?: boolean;
  onAccept?: () => void;
  onStartEdit?: () => void;
  children: ReactNode;
  displayValue?: ReactNode;
  className?: string;
};

/**
 * Marks a value as an AI/heuristic suggestion. Operators must accept or edit — never silent apply.
 */
export function SuggestionField({
  label,
  hint,
  suggested = true,
  accepted = false,
  editing = false,
  onAccept,
  onStartEdit,
  children,
  displayValue,
  className,
}: SuggestionFieldProps) {
  return (
    <div
      className={cn("rounded-md border p-3 space-y-2", className)}
      data-testid="suggestion-field"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          {label}
        </div>
        {suggested ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-accent/15 px-2 py-0.5 text-[10px] font-medium text-accent-foreground">
            <Sparkles className="h-3 w-3" aria-hidden />
            Suggestion — accept or edit
          </span>
        ) : null}
      </div>
      {hint ? <p className="text-[11px] text-muted-foreground">{hint}</p> : null}
      {editing || !displayValue ? (
        children
      ) : (
        <div className="text-sm" data-testid="suggestion-field-display">
          {displayValue}
        </div>
      )}
      {suggested && (onAccept || onStartEdit) ? (
        <div className="flex flex-wrap gap-2">
          {onAccept && !accepted ? (
            <Button type="button" size="sm" variant="secondary" onClick={onAccept}>
              <Check className="h-3.5 w-3.5 mr-1" />
              Accept suggestion
            </Button>
          ) : null}
          {onStartEdit ? (
            <Button type="button" size="sm" variant="outline" onClick={onStartEdit}>
              <Pencil className="h-3.5 w-3.5 mr-1" />
              {editing ? "Done editing" : "Edit"}
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
