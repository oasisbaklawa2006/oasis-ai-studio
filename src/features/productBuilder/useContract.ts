import { useCallback, useEffect, useState } from "react";
import { probeProductBuilderContract } from "./contractClient";

export type ContractState = "checking" | "available" | "unavailable" | "error";

let cached: Promise<"available" | "unavailable" | "error"> | null = null;

/**
 * One probe per page load. Only a confirmed answer ("available" / "unavailable") is cached;
 * a transient failure ("error") is retried on the next mount or via `retry`.
 */
export function useProductBuilderContract(): { state: ContractState; retry: () => void } {
  const [state, setState] = useState<ContractState>("checking");
  const [attempt, setAttempt] = useState(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `attempt` re-runs the probe on retry
  useEffect(() => {
    let live = true;
    cached ??= probeProductBuilderContract();
    const probe = cached;
    void probe.then((s) => {
      if (s === "error" && cached === probe) cached = null;
      if (live) setState(s);
    });
    return () => {
      live = false;
    };
  }, [attempt]);
  const retry = useCallback(() => {
    setState("checking");
    setAttempt((n) => n + 1);
  }, []);
  return { state, retry };
}
