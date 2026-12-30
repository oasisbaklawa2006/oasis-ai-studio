import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AppLayout } from "../AppLayout";

vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({
    user: null,
    roles: ["admin"],
    signOut: vi.fn(),
    loading: false,
    rolesLoading: false,
  }),
}));
vi.mock("@/hooks/useCatalogueReviewer", () => ({
  useCatalogueReviewer: () => ({ isReviewer: false, loading: false }),
}));
vi.mock("@/hooks/useFeatureFlags", () => ({
  useFeatureFlags: () => ({ flags: [], loading: false }),
}));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: vi.fn() } }));

let host: HTMLDivElement;
let root: Root;

beforeEach(async () => {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => {
    root.render(
      <MemoryRouter>
        <TooltipProvider>
          <AppLayout />
        </TooltipProvider>
      </MemoryRouter>,
    );
  });
});

afterEach(() => {
  act(() => {
    root.unmount();
  });
  host.remove();
});

const menuButton = () =>
  host.querySelector<HTMLButtonElement>('button[aria-label="Open navigation"]');
const sidebar = () => host.querySelector("aside");

describe("phone menu", () => {
  it("is out of the keyboard order while closed", () => {
    expect(sidebar()?.className).toContain("max-lg:invisible");
    expect(menuButton()?.getAttribute("aria-expanded")).toBe("false");
  });

  it("takes focus when opened, and Escape closes it and returns to the menu button", () => {
    act(() => {
      menuButton()?.click();
    });
    expect(sidebar()?.className).not.toContain("max-lg:invisible");
    expect(menuButton()?.getAttribute("aria-expanded")).toBe("true");
    expect(sidebar()?.contains(document.activeElement)).toBe(true);
    act(() => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(sidebar()?.className).toContain("max-lg:invisible");
    expect(document.activeElement).toBe(menuButton());
  });
});
