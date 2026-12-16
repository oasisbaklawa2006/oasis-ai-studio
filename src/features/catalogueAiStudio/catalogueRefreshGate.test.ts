import { describe, expect, it } from "vitest";
import { createCatalogueRefreshGate } from "./catalogueRefreshGate";

describe("Catalogue Studio single-flight refresh", () => {
  it("skips timer ticks until the active request settles", () => {
    const gate = createCatalogueRefreshGate();
    const first = gate.begin();
    expect(first?.isCurrent()).toBe(true);
    expect(gate.begin()).toBeNull();
    expect(gate.begin()).toBeNull();
    first?.finish();
    expect(gate.begin()?.isCurrent()).toBe(true);
  });

  it("aborts on disposal or retry and ignores the old finalizer", () => {
    const gate = createCatalogueRefreshGate();
    const first = gate.begin();
    gate.cancel();
    expect(first?.signal.aborted).toBe(true);
    expect(first?.isCurrent()).toBe(false);
    const next = gate.begin();
    first?.finish();
    expect(next?.isCurrent()).toBe(true);
    expect(gate.begin()).toBeNull();
    next?.finish();
    expect(gate.begin()).not.toBeNull();
  });

  it("releases the gate when an async request fails", async () => {
    const gate = createCatalogueRefreshGate();
    const first = gate.begin();
    await expect(
      Promise.reject(new Error("Network failure")).finally(() => first?.finish()),
    ).rejects.toThrow("Network failure");
    expect(gate.begin()?.isCurrent()).toBe(true);
  });
});
