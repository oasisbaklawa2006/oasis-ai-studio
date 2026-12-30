import { Button } from "@/components/ui/button";

/** Shown in place of a list that could not be read, so it never looks empty. */
export function LoadFailed({ what, onRetry }: { what: string; onRetry: () => void }) {
  return (
    <div role="alert" className="col-span-full space-y-2 py-6 text-center text-sm text-destructive">
      <p>Could not load {what}.</p>
      <Button type="button" variant="outline" size="sm" onClick={onRetry}>
        Retry
      </Button>
    </div>
  );
}
