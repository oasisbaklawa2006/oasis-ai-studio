import {
  GUIDED_FAST_CREATE_STEPS,
  type GuidedFastCreateStepId,
} from "@/features/fastCreate/guidedFastCreateFlow";
import { cn } from "@/lib/utils";

type Props = {
  current: GuidedFastCreateStepId;
  className?: string;
};

export function GuidedFastCreateStepper({ current, className }: Props) {
  const currentOrder = GUIDED_FAST_CREATE_STEPS.find((s) => s.id === current)?.order ?? 1;

  return (
    <nav
      aria-label="Guided product create steps"
      className={cn("mb-4", className)}
      data-testid="guided-fast-create-stepper"
    >
      <ol className="flex flex-wrap gap-2">
        {GUIDED_FAST_CREATE_STEPS.map((step) => {
          const active = step.id === current;
          const done = step.order < currentOrder;
          return (
            <li
              key={step.id}
              className={cn(
                "rounded-full border px-3 py-1 text-xs font-medium",
                active && "border-primary bg-primary/10 text-primary",
                done && !active && "border-success/40 bg-success/10 text-success",
                !active && !done && "border-muted text-muted-foreground",
              )}
            >
              <span className="mr-1 tabular-nums">{step.order}.</span>
              {step.label}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
