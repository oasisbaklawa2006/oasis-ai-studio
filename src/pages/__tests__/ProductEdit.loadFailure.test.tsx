import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);

const h = vi.hoisted(() => ({
  fetchProduct: vi.fn(),
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    warning: vi.fn(),
    info: vi.fn(),
    message: vi.fn(),
  },
}));

vi.mock("sonner", () => ({ toast: h.toast }));

vi.mock("@/contexts/AuthContext", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/contexts/AuthContext")>()),
  useAuth: () => ({ roles: ["admin"] }),
}));

vi.mock("@/shared/auth/centralPermissions", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/shared/auth/centralPermissions")>()),
  canWriteProductsDirectly: async () => false,
  isCatalogueContributor: async () => false,
}));

vi.mock("@/integrations/supabase/client", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/integrations/supabase/client")>();
  // Any query chain resolves empty; only the editor's `.single()` row fetch is scripted.
  const emptyQuery = (): unknown =>
    new Proxy(() => {}, {
      get: (_target, key) => {
        if (key === "then") {
          return (done: (result: unknown) => void) => {
            done({ data: [], error: null });
          };
        }
        return key === "single" ? h.fetchProduct : emptyQuery;
      },
      apply: () => emptyQuery(),
    });
  const from = (table: string) =>
    table === "products" ? (emptyQuery as () => unknown)() : real.supabase.from(table as never);
  return {
    ...real,
    supabase: new Proxy(real.supabase, {
      get: (target, key) => (key === "from" ? from : Reflect.get(target, key)),
    }),
  };
});

import ProductEdit from "@/pages/ProductEdit";

const PRODUCT_ID = "00000000-0000-4000-8000-000000000001";

let container: HTMLDivElement;
let root: Root;

const flush = () => act(async () => new Promise((resolve) => setTimeout(resolve, 20)));
const buttons = () => Array.from(container.querySelectorAll("button"));
const button = (name: string) => buttons().find((b) => b.textContent === name);

async function render() {
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={[`/products/${PRODUCT_ID}`]}>
        <Routes>
          <Route path="/products/:id" element={<ProductEdit />} />
        </Routes>
      </MemoryRouter>,
    );
  });
  await flush();
}

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response("[]", { headers: { "content-type": "application/json" } })),
  );
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => {
    root.unmount();
  });
  container.remove();
  localStorage.clear();
  vi.clearAllMocks();
});

describe("ProductEdit when the product cannot be loaded", () => {
  it("shows an error state with no form and no Save", async () => {
    h.fetchProduct.mockResolvedValue({
      data: null,
      error: { message: "JSON object requested, multiple (or no) rows returned" },
    });

    await render();

    expect(container.querySelector("h1")?.textContent).toBe("Product could not be loaded");
    expect(container.querySelector("input, textarea, select")).toBeNull();
    expect(button("Save")).toBeUndefined();
    expect(button("Retry")).toBeDefined();
    expect(button("Back to products")).toBeDefined();
    // The database's own wording is not for staff.
    expect(container.textContent).not.toContain("JSON object requested");
  });

  it("shows a loading message, not a blank form, until the product arrives", async () => {
    h.fetchProduct.mockReturnValue(new Promise(() => {}));

    await render();

    expect(container.querySelector('[role="status"]')?.textContent).toContain("Loading product");
    expect(container.querySelector("input, textarea, select")).toBeNull();
    expect(button("Save")).toBeUndefined();
  });

  it("treats an empty result as a failed load", async () => {
    h.fetchProduct.mockResolvedValue({ data: null, error: null });

    await render();

    expect(button("Retry")).toBeDefined();
    expect(button("Save")).toBeUndefined();
  });

  it("loads the form when Retry succeeds", async () => {
    h.fetchProduct.mockResolvedValueOnce({ data: null, error: { message: "Failed to fetch" } });
    h.fetchProduct.mockResolvedValue({
      data: { id: PRODUCT_ID, product_name: "Test Assorted Box", name: "Test Assorted Box" },
      error: null,
    });

    await render();
    await act(async () => {
      button("Retry")?.click();
    });
    await flush();

    expect(container.querySelector("h1")?.textContent).toBe("Test Assorted Box");
    expect(button("Save")).toBeDefined();
  });
});
