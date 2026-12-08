import { AlertTriangle, CheckCircle2 } from "lucide-react";
import type { ReactNode } from "react";

export type ReadinessBarProps = {
  /** Blocking items, in the order the operator should resolve them. */
  blockers: readonly string[];
  /** Renders a blocker as an actionable control (e.g. jump to its owning tab/field). */
  renderBlocker: (blocker: string) => ReactNode;
  /** Optional one-click jump to the first actionable blocker. */
  onJumpFirst?: (blocker: string) => void;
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
        <span className="type-eyebrow">{ready ? "Ready" : "Blocked"}</span>
        <span className="type-meta tabular-nums">
          {ready
            ? readyLabel
            : `${blockers.length} blocker${blockers.length === 1 ? "" : "s"} to resolve`}
        </span>
        {!ready && onJumpFirst && (
          <button
            type="button"
            className="type-meta ml-auto rounded-md border border-current px-3 py-1 hover:bg-[hsl(var(--hover-subtle))]"
            onClick={() => {
              onJumpFirst(blockers[0]);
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
