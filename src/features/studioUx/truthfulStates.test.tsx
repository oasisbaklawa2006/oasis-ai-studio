import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CatalogueReviewerGate } from "@/components/CatalogueReviewerGate";
import { CatalogueWriteModeBanner } from "@/components/CatalogueWriteModeBanner";
import { DraftReceiptActions } from "@/components/DraftReceiptActions";
import {
  changedPriceForm,
  formWithUnsentPrices,
} from "@/features/productAuthority/safeProductSave";
import { describeAccessChange } from "@/features/studioAccess/describeAccessChange";
import Dashboard from "@/pages/Dashboard";
import { safeReturnPath } from "./safeReturnPath";

const db = vi.hoisted(() => ({
  countError: null as null | { message: string },
  reviewer: { data: true as unknown, error: null as null | { message: string } },
  isReviewer: true,
}));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ roles: ["owner"], loading: false, rolesLoading: false }),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: async () => db.reviewer,
    from: () => ({
      select: async () => ({ count: db.countError ? null : 7, error: db.countError }),
    }),
  },
}));
vi.mock("@/shared/auth/centralPermissions", async (original) => ({
  ...(await original<typeof import("@/shared/auth/centralPermissions")>()),
  canWriteProductsDirectly: async () => true,
}));

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
const settle = () =>
  act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
const mount = async (node: ReactNode) => {
  act(() => {
    root.render(<MemoryRouter>{node}</MemoryRouter>);
  });
  await settle();
};

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  db.countError = null;
  db.reviewer = { data: true, error: null };
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});
afterEach(() => {
  act(() => {
    root.unmount();
  });
  host.remove();
});

describe("Studio states only what is verified", () => {
  it("shows Unavailable and Retry, not 0, when counts cannot be read", async () => {
    db.countError = { message: "503" };
    await mount(<Dashboard />);
    expect(host.textContent).toContain("Unavailable");
    expect(host.textContent).toContain("Retry");
    expect(host.textContent).not.toContain("0In master");
  });

  it("does not claim changes save themselves", async () => {
    await mount(<CatalogueWriteModeBanner />);
    expect(host.textContent).toContain("press Save");
    expect(host.textContent).not.toContain("straight away");
  });

  it("says the reviewer check failed instead of denying access", async () => {
    db.reviewer = { data: null, error: { message: "timeout" } };
    await mount(<CatalogueReviewerGate>inbox</CatalogueReviewerGate>);
    expect(host.textContent).toContain("Could not check");
    expect(host.textContent).not.toContain("inbox is restricted");
    db.reviewer = { data: true, error: null };
    act(() => {
      host.querySelector("button")?.click();
    });
    await settle();
    expect(host.textContent).toBe("inbox");
  });

  it("still denies a verified non-reviewer", async () => {
    db.reviewer = { data: false, error: null };
    await mount(<CatalogueReviewerGate>inbox</CatalogueReviewerGate>);
    expect(host.textContent).toContain("restricted");
    expect(host.textContent).not.toContain("Could not check");
  });

  it("keeps a price that failed to send in the form, so Save sends it again", () => {
    const reloaded = { product_name: "Midya", b2b_price: "" };
    const next = formWithUnsentPrices(reloaded, { b2b_price: 2250 });
    expect(next).toMatchObject({ product_name: "Midya", b2b_price: 2250 });
    expect(changedPriceForm(next, reloaded)).toMatchObject({ b2b_price: 2250 });
  });

  it("offers Approval Inbox only to reviewers after a draft is submitted", async () => {
    db.reviewer = { data: false, error: null };
    await mount(<DraftReceiptActions />);
    expect(host.textContent).not.toContain("Approval Inbox");
    expect(host.textContent).toContain("Back to products");
  });

  it("summarises a rights change before it is saved", () => {
    const before = { studio_status: "active", profile_keys: ["designer"], overrides: {} };
    expect(
      describeAccessChange(before, {
        status: "suspended",
        profiles: ["manager"],
        overrides: { "ai_studio.app.access": false },
      }),
    ).toEqual([
      "Status: active → suspended",
      "Add role: manager",
      "Remove role: designer",
      "app.access: inherit → deny",
    ]);
  });

  it("returns only to a page inside Studio after sign-in", () => {
    expect(safeReturnPath("/products/new/fast?x=1")).toBe("/products/new/fast?x=1");
    for (const bad of [
      "//evil.example",
      "https://evil.example",
      "/\\evil.example",
      "/auth",
      undefined,
    ])
      expect(safeReturnPath(bad)).toBe("/");
  });
});
