import { useEffect, useState } from "react";
import { probeProductBuilderContract } from "./contractClient";

type ContractState = "checking" | "available" | "unavailable";

let cached: Promise<"available" | "unavailable"> | null = null;

/** One probe per page load; builder controls stay closed unless Core's contract is applied. */
export function useProductBuilderContract(): ContractState {
  const [state, setState] = useState<ContractState>("checking");
  useEffect(() => {
    let live = true;
    cached ??= probeProductBuilderContract();
    void cached.then((s) => {
      if (live) setState(s);
    });
    return () => {
      live = false;
    };
  }, []);
  return state;
}
