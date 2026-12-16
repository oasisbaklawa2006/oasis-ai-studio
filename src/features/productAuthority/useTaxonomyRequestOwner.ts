import { useLayoutEffect, useRef } from "react";

type CodeType = "category" | "subcategory" | "packaging";

/** Product-session and parent-category ownership for asynchronous classification creation. */
export function useTaxonomyRequestOwner(sessionKey: string, category: string) {
  const session = useRef<symbol | null>(null);
  const requests = useRef(new Map<CodeType, symbol>());
  const parent = useRef(category);
  const parentRevision = useRef(0);

  const updateCategory = (next: string) => {
    if (parent.current === next) return;
    parent.current = next;
    parentRevision.current += 1;
  };

  useLayoutEffect(() => {
    const pending = requests.current;
    session.current = Symbol(sessionKey);
    pending.clear();
    return () => {
      session.current = null;
      pending.clear();
    };
  }, [sessionKey]);

  useLayoutEffect(() => {
    if (parent.current !== category) {
      parent.current = category;
      parentRevision.current += 1;
    }
  }, [category]);

  function begin(type: CodeType, expectedCategory = parent.current) {
    const owner = session.current;
    if (!owner || (type === "subcategory" && parent.current !== expectedCategory)) return null;
    const request = Symbol(type);
    const startedParent = parentRevision.current;
    requests.current.set(type, request);
    return {
      isCurrent: () =>
        session.current === owner &&
        requests.current.get(type) === request &&
        (type !== "subcategory" || parentRevision.current === startedParent),
    };
  }

  return { begin, updateCategory };
}
