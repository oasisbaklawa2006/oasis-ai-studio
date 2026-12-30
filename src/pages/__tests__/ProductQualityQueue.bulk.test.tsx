import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import ProductQualityQueuePage from "../ProductQualityQueue";

const db = vi.hoisted(() => ({ calls: [] as unknown[][] }));

vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ roles: ["admin"] }) }));
vi.mock("@/lib/permissions", () => ({ canAccessPage: () => true }));
vi.mock("@/features/productQuality/productQualityQueueLoader", () => ({
  loadProductQualityQueue: async () =>
    [
      { productId: "blank", productName: "Blank one", gstRate: null },
      { productId: "other", productName: "Other one", gstRate: 18 },
    ].map((row) => ({
      ...row,
      sku: row.productId,
      legacyName: row.productName,
      storedProductName: row.productName,
      storedGst: { rate: row.gstRate, percentage: row.gstRate },
      pcsPerKg: null,
      heroUrl: null,
      unitFields: {},
      hsnCode: null,
      isActive: true,
      issues: ["missing_gst_hsn"],
      duplicateSignals: [],
      editPath: "/e",
      complianceTabPath: "/c",
      mediaPath: "/m",
    })),
}));
vi.mock("@/integrations/supabase/client", () => {
  const record =
    (name: string) =>
    (...args: unknown[]) => {
      db.calls.push([name, ...args]);
      return chain;
    };
  const chain: Record<string, unknown> = Object.fromEntries(
    ["from", "update", "eq", "is", "or"].map((name) => [name, record(name)]),
  );
  // A blocked write: no error, no rows.
  chain.select = async () => ({ data: [], error: null });
  return { supabase: chain };
});

const settle = () => act(async () => new Promise((resolve) => setTimeout(resolve, 0)));

const button = (label: string) => {
  const found = [...document.querySelectorAll("button")].find((b) =>
    String(b.textContent).includes(label),
  );
  if (!found) throw new Error(`no button ${label}`);
  return found;
};

const press = async (label: string) => {
  act(() => {
    button(label).click();
  });
  await settle();
};

const type = (selector: string, value: string) => {
  const input = document.querySelector<HTMLInputElement>(selector);
  if (!input) throw new Error(`no input ${selector}`);
  act(() => {
    // Unlike assigning .value, this leaves React's change tracking able to see the edit.
    input.setRangeText(value, 0, input.value.length);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
};

const choose = (selector: string, value: string) => {
  const select = document.querySelector<HTMLSelectElement>(selector);
  if (!select) throw new Error(`no select ${selector}`);
  act(() => {
    for (const option of select.options) option.selected = option.value === value;
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
};

describe("bulk fix", () => {
  it("previews first, writes blanks only, and names what failed", async () => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    act(() => {
      root.render(
        <MemoryRouter>
          <ProductQualityQueuePage />
        </MemoryRouter>,
      );
    });
    await settle();
    await press("Select all visible");
    type('input[placeholder*="earch"]', "Blank");
    await settle();
    expect(host.textContent).toContain("1 selected product is hidden");
    type('input[placeholder*="earch"]', "");
    choose("#bulk-field", "gst_rate");
    type("#bulk-value", "5");
    await press("Review changes");
    const preview = () => host.querySelector('[data-testid="bulk-preview"]')?.textContent ?? "";
    expect(preview()).toContain("Blank one: blank → 5");
    expect(preview()).toContain("Other one: keeps 18");
    // Reads happen on load; nothing is written before Confirm.
    expect(db.calls.some(([name]) => name === "update")).toBe(false);

    await press("Confirm 1 change");
    expect(host.querySelector('[role="alert"]')?.textContent).toContain("Blank one");
    expect(db.calls).toContainEqual(["eq", "id", "blank"]);
    expect(db.calls).toContainEqual(["is", "gst_rate", null]);
    expect(db.calls).not.toContainEqual(["eq", "id", "other"]);
    act(() => {
      root.unmount();
    });
    host.remove();
  });
});
