import { useEffect, useState } from "react";
import { checkCatalogueReviewer } from "@/shared/auth/centralPermissions";

type Verdict = boolean | "unverified" | null;

/** Resolves catalogue reviewer RPC on mount — shared by approval surfaces. */
export function useCatalogueReviewer() {
  const [verdict, setVerdict] = useState<Verdict>(null);
  const [attempt, setAttempt] = useState(0);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `attempt` is the manual re-check trigger
  useEffect(() => {
    let cancelled = false;
    setVerdict(null);
    void checkCatalogueReviewer().then((ok) => {
      if (!cancelled) setVerdict(ok ?? "unverified");
    });
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  return {
    isReviewer: verdict === true,
    loading: verdict === null,
    unverified: verdict === "unverified",
    retry: () => {
      setAttempt((n) => n + 1);
    },
  };
}
