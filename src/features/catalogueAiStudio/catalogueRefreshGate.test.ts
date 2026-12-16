import { describe, expect, it, vi } from "vitest";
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

it("bounds a stalled request even when transport ignores abort and permits retry", async () => {
  vi.useFakeTimers();
  try {
    const gate = createCatalogueRefreshGate();
    const first = gate.begin();
    if (!first) throw new Error("Expected a refresh lease");
    const pending = first.run(() => new Promise<string>(() => {}), 30_000);
    const rejected = expect(pending).rejects.toThrow("timed out");
    await vi.advanceTimersByTimeAsync(20_000);
    expect(gate.begin()).toBeNull();
    await vi.advanceTimersByTimeAsync(10_000);
    await rejected;
    expect(first.signal.aborted).toBe(true);
    expect(first.isCurrent()).toBe(true);
    first.finish();
    expect(gate.begin()?.isCurrent()).toBe(true);
  } finally {
    vi.useRealTimers();
  }
});

it("settles an aborted request promptly and ignores its late finalizer", async () => {
  const gate = createCatalogueRefreshGate();
  const first = gate.begin();
  if (!first) throw new Error("Expected a refresh lease");
  const pending = first.run(() => new Promise<string>(() => {}));
  const rejected = expect(pending).rejects.toThrow("cancelled");
  gate.cancel();
  const next = gate.begin();
  await rejected;
  first.finish();
  expect(next?.isCurrent()).toBe(true);
  next?.finish();
});
