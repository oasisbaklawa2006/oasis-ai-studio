import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import DataCorrection from "./DataCorrection";

const mocks = vi.hoisted(() => ({ products: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ roles: ["admin"] }) }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (table: string) => ({
      select: () =>
        table === "products"
          ? { order: mocks.products }
          : { eq: () => Promise.resolve({ data: [], error: null }) },
    }),
  },
}));

let host: HTMLDivElement;
let root: Root;
const render = () =>
  act(async () => {
    root.render(
      <MemoryRouter>
        <DataCorrection />
      </MemoryRouter>,
    );
  });

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => {
    root.unmount();
  });
  host.remove();
  vi.clearAllMocks();
});

it("does not report 0 products while they are still loading", async () => {
  mocks.products.mockReturnValue(new Promise(() => {}));
  await render();
  expect(host.textContent).toContain("Loading products");
  expect(host.textContent).not.toContain("0 of 0 products");
});

it("explains a failed load in plain words and can retry", async () => {
  mocks.products.mockResolvedValue({
    data: null,
    error: { message: "TypeError: Failed to fetch" },
  });
  await render();
  expect(host.textContent).toContain("Check your connection and try again");
  expect(host.textContent).not.toContain("TypeError");
  expect(host.textContent).not.toContain("0 of 0 products");
  expect(host.textContent).not.toContain("No products match these filters");
  const retry = Array.from(host.querySelectorAll("button")).find((b) => b.textContent === "Retry");
  mocks.products.mockResolvedValue({ data: [], error: null });
  await act(async () => {
    retry?.click();
  });
  expect(host.textContent).toContain("0 of 0 products");
});
