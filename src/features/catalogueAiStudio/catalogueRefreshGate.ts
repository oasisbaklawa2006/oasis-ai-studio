const PRODUCTS_REQUEST_TIMEOUT_MS = 30_000;

/** Bound even a transport that ignores abort, and clear the timer when the request settles. */
async function withDeadline<T>(
  controller: AbortController,
  load: (signal: AbortSignal) => PromiseLike<T>,
  timeoutMs: number,
): Promise<T> {
  const { signal } = controller;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let onAbort: (() => void) | undefined;
  try {
    const deadline = new Promise<never>((_, reject) => {
      onAbort = () => {
        reject(new Error("Products request cancelled."));
      };
      if (signal.aborted) {
        onAbort();
        return;
      }
      signal.addEventListener("abort", onAbort, { once: true });
      timer = setTimeout(() => {
        reject(new Error("Products request timed out. Please retry."));
        controller.abort();
      }, timeoutMs);
    });
    // A rejection after the race has settled must not surface as an unhandled rejection.
    deadline.catch(() => undefined);
    return await Promise.race([deadline, Promise.resolve().then(() => load(signal))]);
  } finally {
    clearTimeout(timer);
    if (onAbort) signal.removeEventListener("abort", onAbort);
  }
}

/** Own exactly one products request. Cancel invalidates the lease before aborting transport. */
export function createCatalogueRefreshGate() {
  let active: AbortController | null = null;

  function begin() {
    if (active) return null;
    const controller = new AbortController();
    active = controller;
    return {
      signal: controller.signal,
      // Timeout aborts transport but still owns the error/loading finalizer.
      isCurrent: () => active === controller,
      run: <T>(
        load: (signal: AbortSignal) => PromiseLike<T>,
        timeoutMs = PRODUCTS_REQUEST_TIMEOUT_MS,
      ) => withDeadline(controller, load, timeoutMs),
      finish: () => {
        if (active === controller) active = null;
      },
    };
  }

  function cancel() {
    const controller = active;
    active = null;
    controller?.abort();
  }

  return { begin, cancel };
}
