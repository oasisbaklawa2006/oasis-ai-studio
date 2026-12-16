import { CheckCircle2, Circle } from "lucide-react";
import type { ReadinessAction, ReadinessLane } from "@/features/productAuthority/readinessStrip";
import { cn } from "@/lib/utils";

/**
 * One live strip with three separate readiness lanes. Each missing item is a clickable pill that
 * jumps straight to the exact field.
 */
export function ProductReadinessStrip({
  lanes,
  onAction,
}: {
  lanes: ReadinessLane[];
  onAction: (action: ReadinessAction) => void;
}) {
  return (
    <section
      aria-label="Product readiness"
      className="mb-4 grid gap-2 rounded-lg border border-border/60 bg-card p-3 md:grid-cols-3"
    >
      {lanes.map((lane) => (
        <div key={lane.key} className="min-w-0 space-y-1.5">
          <div className="flex items-center gap-1.5 text-xs font-semibold">
            {lane.ready ? (
              <CheckCircle2 className="h-4 w-4 text-success" aria-hidden="true" />
            ) : (
              <Circle className="h-4 w-4 text-warning" aria-hidden="true" />
            )}
            <span>{lane.title}</span>
            <span
              className={cn("font-normal", lane.ready ? "text-success" : "text-muted-foreground")}
            >
              {lane.ready ? "Ready" : `${lane.actions.length} to do`}
            </span>
          </div>
          {!lane.ready && (
            <div className="flex flex-wrap gap-1.5">
              {lane.actions.map((a) => (
                <button
                  key={`${a.target}-${a.label}`}
                  type="button"
                  className="rounded-full border border-warning/40 bg-warning/10 px-2.5 py-0.5 text-[11px] hover:bg-warning/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  onClick={() => {
                    onAction(a);
                  }}
                >
                  {a.label}
                </button>
              ))}
            </div>
          )}
        </div>
      ))}
    </section>
  );
}
