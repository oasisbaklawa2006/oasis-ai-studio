import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AliasManager } from "./AliasManager";

const mocks = vi.hoisted(() => ({
  order: vi.fn(),
  pendingRemovals: vi.fn(),
  notify: vi.fn(),
  roles: ["owner"],
  hasPermission: vi.fn(),
  isContributor: vi.fn(),
  rpc: vi.fn(),
  submitDraft: vi.fn(),
  error: vi.fn(),
}));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ roles: mocks.roles }) }));
vi.mock("sonner", () => ({ toast: { error: mocks.error, success: vi.fn(), info: vi.fn() } }));
vi.mock("@/shared/auth/centralPermissions", () => ({
  canWriteMasterDirectly: async () => true,
  isCatalogueContributor: mocks.isContributor,
  hasPermission: mocks.hasPermission,
}));
vi.mock("@/features/catalogueDrafts/draftService", () => ({
  submitCatalogueDraft: mocks.submitDraft,
}));
vi.mock("@/integrations/supabase/client", () => ({
  // No insert/delete: Core grants browsers SELECT only, so a table write must fail the test.
  supabase: {
    from: (table: string) =>
      table === "catalogue_alias_drafts"
        ? { select: () => ({ eq: () => ({ eq: () => ({ in: mocks.pendingRemovals }) }) }) }
        : { select: () => ({ eq: () => ({ order: mocks.order }) }) },
    rpc: mocks.rpc,
  },
}));
let root: Root;
let container: HTMLDivElement;
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.clearAllMocks();
  mocks.order.mockResolvedValue({ data: [], error: null });
  mocks.pendingRemovals.mockResolvedValue({ data: [], error: null });
  mocks.roles = ["owner"];
  mocks.hasPermission.mockResolvedValue(true);
  mocks.isContributor.mockResolvedValue(false);
  mocks.submitDraft.mockResolvedValue({ ok: true, message: "Submitted" });
  mocks.rpc.mockResolvedValue({ data: { id: "new-alias" }, error: null });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});
async function render(productId = "core-product", callback: () => void = mocks.notify) {
  await act(async () =>
    root.render(
      <AliasManager
        productId={productId}
        productName="Canonical name"
        onAliasesChange={callback}
      />,
    ),
  );
}
describe("canonical alias load recovery", () => {
  it("does not refresh the parent or refetch when its callback identity changes", async () => {
    await render();
    await render("core-product", () => mocks.notify());
    expect(mocks.order).toHaveBeenCalledTimes(1);
    expect(mocks.notify).not.toHaveBeenCalled();
  });
  it("shows a retry after a rejected read instead of claiming an empty catalogue", async () => {
    mocks.order.mockRejectedValueOnce(new Error("Connection interrupted"));
    await render();
    expect(container.textContent).toContain("Aliases could not be loaded");
    const retry = [...container.querySelectorAll("button")].find(
      (b) => b.textContent === "Retry aliases",
    );
    expect(retry).toBeDefined();
    await act(async () => retry?.click());
    expect(mocks.order).toHaveBeenCalledTimes(2);
    expect(container.textContent).not.toContain("Aliases could not be loaded");
  });
  it("ignores a response for a product that is no longer selected", async () => {
    let finish: (value: unknown) => void = () => {};
    mocks.order.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    await render("old-product");
    await render("new-product");
    await act(async () =>
      finish({
        data: [
          {
            id: "old-alias",
            alias_text: "Wrong product alias",
            product_id: "old-product",
            canonical_name: "Old name",
          },
        ],
        error: null,
      }),
    );
    expect(container.textContent).not.toContain("Wrong product alias");
    expect(mocks.order).toHaveBeenCalledTimes(2);
  });
});

const aliasRow = {
  id: "alias-1",
  alias_text: "Kaju Kitta",
  canonical_name: "Canonical name",
  product_id: "core-product",
};
const removeButton = () =>
  container.querySelector<HTMLButtonElement>('[aria-label="Request removal of Kaju Kitta"]');
async function addAlias(text: string) {
  const input = container.querySelector<HTMLInputElement>('input[placeholder="e.g. Kaju Kitta"]');
  if (!input) throw new Error("alias input is not shown");
  await act(async () => {
    // Calls the native setter, which React needs to notice the change.
    Reflect.set(Object.getPrototypeOf(input), "value", text, input);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  const add = input.closest(".grid")?.querySelector("button");
  await act(async () => add?.click());
}

describe("governed alias writes", () => {
  it("adds an admin's alias through Core's governed writer", async () => {
    await render();
    await addAlias("Cashew Kitta");
    expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith("upsert_product_alias_governed", {
      p_product_id: "core-product",
      p_alias: "Cashew Kitta",
    });
    expect(mocks.notify).toHaveBeenCalledTimes(1);
  });
  it("shows Core's refusal instead of reporting the alias as saved", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { message: "ALIAS_WRITE_FORBIDDEN" } });
    await render();
    await addAlias("Cashew Kitta");
    expect(mocks.error).toHaveBeenCalledWith("Core allows only admins to add aliases directly.");
    expect(mocks.notify).not.toHaveBeenCalled();
  });
  it("does not count an alias the product already has as added", async () => {
    mocks.order.mockResolvedValue({ data: [aliasRow], error: null });
    mocks.rpc.mockResolvedValue({ data: aliasRow, error: null });
    await render();
    await addAlias("kaju kitta");
    expect(mocks.rpc).toHaveBeenCalledTimes(1);
    expect(mocks.notify).not.toHaveBeenCalled();
  });
  it("requests a reviewed removal and keeps the alias listed", async () => {
    mocks.order.mockResolvedValue({ data: [aliasRow], error: null });
    await render();
    await act(async () => removeButton()?.click());
    expect(mocks.submitDraft).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        draftType: "alias",
        operation: "delete_request",
        targetRecordId: "alias-1",
      }),
    );
    expect(container.textContent).toContain("Kaju Kitta");
  });
  it("does not offer a second removal request after one is sent", async () => {
    mocks.order.mockResolvedValue({ data: [aliasRow], error: null });
    await render();
    await act(async () => removeButton()?.click());
    expect(removeButton()).toBeNull();
    expect(container.textContent).toContain("Removal requested");
  });
  it("keeps removal available when the request fails", async () => {
    mocks.order.mockResolvedValue({ data: [aliasRow], error: null });
    mocks.submitDraft.mockResolvedValue({ ok: false, message: "Refused" });
    await render();
    await act(async () => removeButton()?.click());
    expect(removeButton()).not.toBeNull();
  });
  it("shows a removal that was already waiting for review", async () => {
    mocks.order.mockResolvedValue({ data: [aliasRow], error: null });
    mocks.pendingRemovals.mockResolvedValue({
      data: [{ target_record_id: "alias-1" }],
      error: null,
    });
    await render();
    expect(container.textContent).toContain("Kaju Kitta");
    expect(removeButton()).toBeNull();
    expect(container.textContent).toContain("Removal requested");
  });
  it("still lists aliases when pending removals cannot be read", async () => {
    mocks.order.mockResolvedValue({ data: [aliasRow], error: null });
    mocks.pendingRemovals.mockResolvedValue({ data: null, error: { message: "denied" } });
    await render();
    expect(removeButton()).not.toBeNull();
  });
  it("hides removal from admins Core would refuse", async () => {
    mocks.hasPermission.mockResolvedValue(false);
    mocks.order.mockResolvedValue({ data: [aliasRow], error: null });
    await render();
    expect(container.textContent).toContain("Kaju Kitta");
    expect(removeButton()).toBeNull();
  });
  it("ignores a permission answer that arrives after the roles changed", async () => {
    mocks.order.mockResolvedValue({ data: [aliasRow], error: null });
    let finish: (value: boolean) => void = () => {};
    mocks.hasPermission
      .mockImplementationOnce(
        () =>
          new Promise<boolean>((resolve) => {
            finish = resolve;
          }),
      )
      .mockResolvedValue(false);
    await render();
    mocks.roles = ["admin"];
    await render();
    await act(async () => {
      finish(true);
    });
    expect(removeButton()).toBeNull();
  });
  it("sends a contributor's alias for review even when they may edit products", async () => {
    mocks.roles = ["catalogue_contributor"];
    mocks.isContributor.mockResolvedValue(true);
    await render();
    await addAlias("Cashew Kitta");
    expect(mocks.submitDraft).toHaveBeenCalledWith(
      expect.objectContaining({ operation: "create" }),
    );
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});
