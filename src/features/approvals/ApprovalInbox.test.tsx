import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import ApprovalInbox from "./ApprovalInbox";
import { formatPricing } from "./formatPricing";

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), rows: vi.fn(), success: vi.fn(), error: vi.fn() }));
vi.mock("@/hooks/useCatalogueReviewer", () => ({
  useCatalogueReviewer: () => ({ isReviewer: true, loading: false }),
}));
vi.mock("sonner", () => ({
  toast: { success: mocks.success, error: mocks.error, warning: vi.fn() },
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: mocks.rpc,
    from: (table: string) => ({
      select: () => ({ in: () => ({ order: () => mocks.rows(table) }) }),
    }),
  },
}));
let container: HTMLDivElement;
let root: Root;
const renderInbox = () => (
  <MemoryRouter>
    <ApprovalInbox />
  </MemoryRouter>
);
beforeEach(() => {
  vi.clearAllMocks();
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  mocks.rows.mockImplementation(async (table) => ({
    error: null,
    data:
      table === "catalogue_bom_drafts"
        ? [{ id: "fixture", status: "pending_approval", payload: {} }]
        : [],
  }));
});
afterEach(async () => {
  await act(async () => {
    root.unmount();
  });
  container.remove();
});
it("does not announce approval for Core's HTTP-success unmapped result", async () => {
  mocks.rpc.mockResolvedValue({
    error: null,
    data: { ok: false, message: "Approval mapping not finalized" },
  });
  await act(async () => {
    root.render(renderInbox());
  });
  const button = Array.from(container.querySelectorAll("button")).find(
    (b) => b.textContent === "Approve",
  );
  expect(button).toBeDefined();
  await act(async () => {
    button?.click();
  });
  expect(mocks.success).not.toHaveBeenCalled();
  expect(mocks.error).toHaveBeenCalledWith("Approval mapping not finalized");
});
it("fails closed with retry UX when one draft source fails", async () => {
  mocks.rows.mockRejectedValue(new Error("offline"));
  await act(async () => {
    root.render(renderInbox());
  });
  expect(container.textContent).toContain("Could not refresh approval inbox");
  expect(container.textContent).toContain("Retry");
  expect(
    Array.from(container.querySelectorAll("button")).find((b) => b.textContent === "Approve"),
  ).toBeUndefined();
});

it("lists a new alias removal above older drafts of other types, by name", async () => {
  mocks.rows.mockImplementation(async (table) => ({
    error: null,
    data:
      table === "catalogue_product_drafts"
        ? [
            {
              id: "old-product",
              status: "pending_approval",
              submitted_at: "2026-12-15T07:37:39+00:00",
              payload: { product_name: "Older product" },
            },
          ]
        : table === "catalogue_alias_drafts"
          ? [
              {
                id: "new-alias",
                status: "pending_approval",
                operation: "delete_request",
                submitted_at: "2026-12-23T14:41:14+00:00",
                payload: { alias_text: "Milk chocolate dragees", canonical_name: "Test 1" },
              },
            ]
          : [],
  }));
  await act(async () => {
    root.render(renderInbox());
  });
  expect(container.textContent).toContain("Alias: Milk chocolate dragees");
  expect(container.textContent).toContain("Older product");
  const html = container.innerHTML;
  expect(html.indexOf("new-alias")).toBeLessThan(html.indexOf("old-product"));
});

it("formats only trusted scalar pricing values", () => {
  expect(
    formatPricing({ pricing: { mrp: 125, b2b_price: " 100 ", export_price: 0, gst_rate: 5 } }),
  ).toBe("MRP: 125 • B2B: 100 • Export: 0 • GST: 5");
  expect(formatPricing({ pricing: { mrp: { amount: 125 } } })).toBe("—");
  expect(formatPricing({ pricing: "legacy price" })).toBe("legacy price");
  expect(formatPricing({ pricing: { nested: { value: "bad fallback" } } })).toBe("—");
  expect(formatPricing({ pricing: null })).toBe("—");
  expect(formatPricing({ pricing: { mrp: "   " } })).toBe("—");
  expect(formatPricing({ pricing: "   " })).toBe("—");
});

const isNamed = (text: string | null, label: string | RegExp) =>
  typeof label === "string" ? text === label : text !== null && label.test(text);
const buttonNamed = (label: string | RegExp) =>
  Array.from(document.querySelectorAll("button")).find((b) => isNamed(b.textContent, label));
const uploaded = (id: string, sku: string | null = null) => ({
  id,
  status: "pending_approval",
  operation: "create",
  submitted_at: "2026-12-25T07:00:00+00:00",
  payload: {
    category1_import: true,
    identity: { product_name: `Product ${id}`, sku },
    sku_draft: { sku },
  },
});
const onlyFrom = (source: string, data: unknown[]) =>
  mocks.rows.mockImplementation(async (table) => ({
    error: null,
    data: table === source ? data : [],
  }));
const approvedResult = (_name: string, args: { draft_id: string }) =>
  Promise.resolve({
    error: null,
    data: {
      ok: true,
      action: "approved",
      draft_id: args.draft_id,
      draft_table: "catalogue_product_drafts",
    },
  });

it("offers approval for an uploaded product whose code Core will issue", async () => {
  onlyFrom("catalogue_product_drafts", [uploaded("a")]);
  await act(async () => {
    root.render(renderInbox());
  });
  expect(buttonNamed("Approve")?.disabled).toBe(false);
  expect(container.textContent).not.toContain("not in the Oasis format");
});

it("still blocks a draft that carries a wrong product code", async () => {
  onlyFrom("catalogue_product_drafts", [uploaded("a", "ABC-1")]);
  await act(async () => {
    root.render(renderInbox());
  });
  expect(buttonNamed(/^Approve all/)).toBeUndefined();
  await act(async () => buttonNamed("Approve")?.click());
  expect(mocks.rpc).not.toHaveBeenCalled();
  expect(mocks.error).toHaveBeenCalledWith(
    expect.stringContaining("SKU ABC-1 is not in the Oasis format"),
  );
});

it("approves every uploaded product after one confirmation and names the ones that failed", async () => {
  onlyFrom("catalogue_product_drafts", [uploaded("a"), uploaded("b"), uploaded("c")]);
  mocks.rpc.mockImplementation((name: string, args: { draft_id: string }) =>
    args.draft_id === "b"
      ? Promise.resolve({ error: { message: "Category is missing" }, data: null })
      : approvedResult(name, args),
  );
  await act(async () => {
    root.render(renderInbox());
  });
  await act(async () => buttonNamed(/^Approve all 3/)?.click());
  expect(mocks.rpc).not.toHaveBeenCalled();
  await act(async () => buttonNamed(/^(Yes, approve|Approve) (all )?3/)?.click());
  expect(mocks.rpc.mock.calls.map(([, args]) => args.draft_id).sort()).toEqual(["a", "b", "c"]);
  expect(document.body.textContent).toContain("Product b");
  expect(document.body.textContent).toContain("Category is missing");
});

it("shows what a price draft would change", async () => {
  onlyFrom("catalogue_pricing_drafts", [
    {
      id: "price",
      status: "pending_approval",
      payload: {
        product_name: "Cashew Finger",
        price_channel: "b2b",
        calculated_price: 1200,
        uom: "kg",
        gst_rate: null,
      },
    },
  ]);
  await act(async () => {
    root.render(renderInbox());
  });
  expect(container.textContent).toContain("Product: Cashew Finger");
  expect(container.textContent).toContain("Price: ₹1200 per kg");
  expect(container.textContent).toContain("GST: Not set");
});

it("includes changes to existing products from the upload in approve all", async () => {
  onlyFrom("catalogue_product_drafts", [uploaded("a"), { ...uploaded("b"), operation: "update" }]);
  mocks.rpc.mockImplementation(approvedResult);
  await act(async () => {
    root.render(renderInbox());
  });
  await act(async () => buttonNamed(/^Approve all 2/)?.click());
  await act(async () => buttonNamed(/^(Yes, approve|Approve) (all )?2/)?.click());
  expect(mocks.rpc.mock.calls.map(([, args]) => args.draft_id).sort()).toEqual(["a", "b"]);
});

it.each([
  ["while loading", () => new Promise<never>(() => {})],
  ["after a failed load", () => Promise.reject(new Error("offline"))],
])("does not call the inbox empty %s", async (_when, answer) => {
  mocks.rows.mockImplementation(answer);
  await act(async () => {
    root.render(renderInbox());
  });
  expect(container.textContent).not.toContain("No items in this section");
  expect(container.textContent).not.toContain("(0)");
});
