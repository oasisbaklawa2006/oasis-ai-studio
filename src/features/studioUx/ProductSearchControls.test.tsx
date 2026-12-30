import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import { ProductSearchControls } from "./ProductSearchControls";

vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);

describe("product search controls", () => {
  it("names the search box and the icon-only filter button, and keeps a focus outline", () => {
    const host = document.createElement("div");
    const root = createRoot(host);
    act(() => {
      root.render(
        <ProductSearchControls
          query=""
          onQuery={vi.fn()}
          filtersOpen={false}
          activeFilters={2}
          onToggleFilters={vi.fn()}
        />,
      );
    });
    const filters = host.querySelector('button[aria-label="Filters, 2 active"]');
    expect(filters?.getAttribute("aria-expanded")).toBe("false");
    const search = host.querySelector('input[aria-label="Search products"]');
    expect(search?.className).toContain("focus-visible:ring-2");
    expect(search?.className).not.toContain("focus-visible:ring-0");
    act(() => {
      root.unmount();
    });
  });
});
