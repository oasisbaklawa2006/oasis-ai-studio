import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, expect, it, vi } from "vitest";
import type { SkuCodeRule } from "@/lib/skuCodeRules";
import { SkuBuilder } from "./SkuBuilder";

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc } }));
vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));
vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
afterAll(() => vi.unstubAllGlobals());

it("enables SKU generation immediately when the Full Editor adds a persisted subcategory", async () => {
  const host = document.createElement("div");
  const root = createRoot(host);
  const onChange = vi.fn();
  const baseRules: SkuCodeRule[] = [
    { code_type: "division", code: "AS", label: "Arabic sweets" },
    { code_type: "category", code: "BKL", label: "Baklawa" },
    { code_type: "packaging", code: "TIN", label: "Tin" },
  ];
  const newRule: SkuCodeRule = {
    code_type: "subcategory",
    code: "CDR",
    label: "Coconut Durum",
    description: "category:BKL",
    is_active: true,
  };
  const value = { category_code: "BKL", subcategory_code: "CDR", packaging_code: "TIN" };
  const button = () =>
    Array.from(host.querySelectorAll("button")).find((node) => node.textContent === "Generate SKU");
  async function render(rules: SkuCodeRule[]) {
    await act(async () => {
      root.render(
        <SkuBuilder
          value={value}
          rules={rules}
          rulesLoaded
          canOverride={false}
          onChange={onChange}
        />,
      );
    });
  }
  try {
    rpc.mockResolvedValue({ data: "AS-BKL-CDR-TIN-0001", error: null });
    await render(baseRules);
    expect(button()?.disabled).toBe(true);
    await render([...baseRules, newRule]);
    expect(button()?.disabled).toBe(false);
    await act(async () => {
      button()?.click();
    });
    expect(rpc).toHaveBeenCalledWith("generate_oasis_sku", {
      _division_code: "AS",
      _category_code: "BKL",
      _subcategory_code: "CDR",
      _packaging_code: "TIN",
    });
    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({ sku: "AS-BKL-CDR-TIN-0001", sku_locked: true, serial_no: 1 }),
    );
  } finally {
    await act(async () => {
      root.unmount();
    });
    host.remove();
  }
});
