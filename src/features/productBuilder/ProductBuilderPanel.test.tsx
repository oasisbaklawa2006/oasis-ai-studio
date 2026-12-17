import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ProductArchetype } from "./archetypeCascade";
import type { ProductBuilderForm } from "./contract";
import { HamperBillingPreviewCard } from "./HamperBillingPreviewCard";
import { previewHamperBilling } from "./hamperBilling";
import { ProductBuilderPanel } from "./ProductBuilderPanel";

vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);

vi.mock("./coreRpc", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./coreRpc")>();
  return {
    ...actual,
    fetchActiveCartonFitments: vi.fn().mockResolvedValue([]),
    addTaxonomyOption: vi.fn(),
  };
});

let root: Root | null = null;
let host: HTMLDivElement | null = null;

async function mount(node: React.ReactElement) {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => {
    root?.render(node);
  });
  return host;
}

afterEach(async () => {
  await act(async () => root?.unmount());
  host?.remove();
  root = null;
  host = null;
});

const panel = (archetype: ProductArchetype, value: ProductBuilderForm, onChange = vi.fn()) => (
  <ProductBuilderPanel archetype={archetype} value={value} onChange={onChange} />
);

describe("ProductBuilderPanel", () => {
  it("renders dietary type for edibles", async () => {
    const el = await mount(panel("rgs_edible", {}));
    expect(el.querySelector("#pb-dietary")).not.toBeNull();
  });

  it("omits dietary type for packaging and hampers (zero-NA)", async () => {
    const el = await mount(panel("packaging_material", {}));
    expect(el.querySelector("#pb-dietary")).toBeNull();
  });

  it("toggles internal-only usage scope through onChange", async () => {
    const onChange = vi.fn();
    const el = await mount(panel("rgs_edible", { usage_scope: "sellable" }, onChange));
    await act(async () => {
      el.querySelector<HTMLButtonElement>("#pb-usage-scope")?.click();
    });
    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({ usage_scope: "internal_only" }),
    );
  });

  it("drops a storage spec when its mode is switched off", async () => {
    const onChange = vi.fn();
    const el = await mount(
      panel(
        "rgs_edible",
        { storage_modes: ["frozen"], storage_specs: [{ mode: "frozen", shelf_life_days: "90" }] },
        onChange,
      ),
    );
    const frozen = [...el.querySelectorAll<HTMLInputElement>("input[type=checkbox]")].find((i) =>
      (i.parentElement?.textContent ?? "").includes("frozen"),
    );
    await act(async () => frozen?.click());
    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({ storage_modes: [], storage_specs: [] }),
    );
  });

  it("warns that combined billing applies the highest GST rate", async () => {
    const el = await mount(panel("hamper", { hamper_billing_mode: "combined_single_line" }));
    expect(el.textContent).toMatch(/highest component GST rate/i);
  });
});

describe("HamperBillingPreviewCard", () => {
  it("surfaces the unknown-rate guard", async () => {
    const preview = previewHamperBilling("combined_single_line", [
      { name: "x", quantity: 1, mrp: 10 },
    ]);
    const el = await mount(<HamperBillingPreviewCard preview={preview} />);
    expect(el.textContent).toMatch(/no GST rate/i);
  });

  it("shows the highest-rate warning and group when every rate is known", async () => {
    const preview = previewHamperBilling("combined_single_line", [
      { name: "a", quantity: 1, mrp: 10, gst_rate: 5 },
      { name: "b", quantity: 1, mrp: 10, gst_rate: 18 },
    ]);
    const el = await mount(<HamperBillingPreviewCard preview={preview} />);
    expect(el.textContent).toMatch(/highest GST rate/i);
    expect(el.textContent).toMatch(/18% GST/);
  });
});
