/** Own exactly one products request. Cancel invalidates the lease before aborting transport. */
export function createCatalogueRefreshGate() {
  let active: AbortController | null = null;

  function begin() {
    if (active) return null;
    const controller = new AbortController();
    active = controller;
    return {
      signal: controller.signal,
      isCurrent: () => active === controller && !controller.signal.aborted,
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
