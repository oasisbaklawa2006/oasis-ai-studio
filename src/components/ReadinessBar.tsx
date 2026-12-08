import { AlertTriangle, CheckCircle2 } from "lucide-react";
import type { ReactNode } from "react";

export type ReadinessBarProps = {
  /** Blocking items, in the order the operator should resolve them. */
  blockers: readonly string[];
  /** Renders a blocker as an actionable control (e.g. jump to its owning tab/field). */
  renderBlocker: (blocker: string) => ReactNode;
  /** One-click jump handler; receives the first *actionable* blocker. */
  onJumpFirst?: (blocker: string) => void;
  /**
   * First blocker whose owning tab/field is currently available. When omitted or
   * empty the jump control is not rendered (never jump into a hidden/inactive tab).
   */
  firstActionable?: string;
  readyLabel?: string;
};

/**
 * Sticky readiness summary. Status is conveyed by icon + text, never colour alone.
 * It only reflects blockers computed elsewhere; it never loosens a save or catalogue gate.
 */
export function ReadinessBar({
  blockers,
  renderBlocker,
  onJumpFirst,
  firstActionable,
  readyLabel = "Core essentials complete",
}: ReadinessBarProps) {
  const ready = blockers.length === 0;
  return (
    <section
      aria-label="Product readiness"
      data-testid="readiness-bar"
      data-state={ready ? "ready" : "blocked"}
      className={`sticky top-0 z-20 mb-4 rounded-lg border p-3 ${
        ready ? "status-ready" : "status-warning"
      }`}
    >
      <div className="flex flex-wrap items-center gap-3">
        {ready ? (
          <CheckCircle2 aria-hidden="true" className="h-4 w-4" />
        ) : (
          <AlertTriangle aria-hidden="true" className="h-4 w-4" />
        )}
        <div role="status" aria-live="polite" className="flex items-center gap-3">
          <span className="type-eyebrow">{ready ? "Ready" : "Blocked"}</span>
          <span className="type-meta tabular-nums">
            {ready
              ? readyLabel
              : `${blockers.length} blocker${blockers.length === 1 ? "" : "s"} to resolve`}
          </span>
        </div>
        {!ready && onJumpFirst && firstActionable && (
          <button
            type="button"
            className="type-meta ml-auto rounded-md border border-current px-3 py-1 hover:bg-[hsl(var(--hover-subtle))]"
            onClick={() => {
              onJumpFirst(firstActionable);
            }}
          >
            Jump to first blocker
          </button>
        )}
      </div>
      {!ready && (
        <ul className="type-meta mt-2 list-disc pl-5">
          {blockers.map((b) => (
            <li key={b}>{renderBlocker(b)}</li>
          ))}
        </ul>
      )}
    </section>
  );
}
