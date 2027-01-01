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

// jsdom applies no media queries, so these check the controls and what they do; the widths at
// which they show are checked in a browser.
const barHtml = () => container.querySelector('[aria-label="Editor actions"]') as HTMLElement;
const barButton = (name: string) =>
  Array.from(barHtml().querySelectorAll("button")).find((b) => b.textContent === name);
const stepHtml = () =>
  container.querySelector('select[aria-label="Editor step"]') as HTMLSelectElement;

beforeEach(() => {
  h.fetchProduct.mockResolvedValue({
    data: {
      id: PRODUCT_ID,
      product_name: "Test Assorted Box",
      name: "Test Assorted Box",
      product_class: "finished_good",
      category: "Baklawa",
    },
    error: null,
  });
});

describe("ProductEdit on a phone", () => {
  it("names the step and how many there are", async () => {
    await render();

    const labels = Array.from(stepHtml().options).map((o) => o.textContent);
    expect(labels[0]).toBe("Step 1 of 4: Basics & Classification");
    expect(labels[3]).toBe("Step 4 of 4: Shipping & Carton");
  });

  it("keeps Back, Save and Next step in a bar that stays on screen", async () => {
    await render();

    expect(barHtml().className).toContain("fixed");
    expect(barHtml().className).toContain("sm:hidden");
    expect(barButton("Back")).toBeDefined();
    expect(barButton("Save")).toBeDefined();
    await act(async () => barButton("Next step")?.click());
    await flush();

    expect(stepHtml().value).toBe("uom");
  });
});
