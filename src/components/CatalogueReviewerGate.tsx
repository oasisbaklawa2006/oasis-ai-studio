import type { ReactNode } from "react";
import { useCatalogueReviewer } from "@/hooks/useCatalogueReviewer";
import { AccessRestricted } from "./AccessRestricted";

const REVIEWER_NOTE =
  "The approval inbox is restricted to catalogue reviewers. Contact an Owner or Admin to request reviewer access.";

export const CatalogueReviewerGate = ({ children }: { children: ReactNode }) => {
  const { isReviewer, loading, unverified, retry } = useCatalogueReviewer();

  if (loading) {
    return (
      <div className="min-h-[40vh] flex items-center justify-center text-muted-foreground">
        Loading your account…
      </div>
    );
  }

  if (unverified) {
    return (
      <div role="alert" className="min-h-[40vh] flex flex-col items-center justify-center gap-3">
        <p>Could not check your reviewer access. Nothing has changed about your rights.</p>
        <button type="button" className="underline text-sm" onClick={retry}>
          Retry
        </button>
      </div>
    );
  }

  if (!isReviewer) return <AccessRestricted note={REVIEWER_NOTE} />;
  return <>{children}</>;
};
