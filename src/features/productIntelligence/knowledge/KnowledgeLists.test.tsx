import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import KnowledgeLists from "./KnowledgeLists";

const row = (over: Record<string, unknown> = {}) => ({
  id: "8b000000-0000-4000-8000-000000000001",
  lifecycle: "DRAFT",
  product_count: 20,
  alias_count: 4,
  created_at: "2026-12-30T10:00:00Z",
  created_by_me: false,
  can_activate: false,
  ...over,
});

const rpcReturning = (rows: unknown, errors: Record<string, string> = {}) => {
  const failures = new Map(Object.entries(errors));
  return vi.fn((name: string) => {
    const message = failures.get(name);
    return Promise.resolve(
      message
        ? { data: null, error: { message } }
        : { data: name === "whatsapp_list_intelligence_knowledge_v1" ? rows : null, error: null },
    );
  });
};

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => {
    root.unmount();
  });
  container.remove();
});
const show = (rpc: ReturnType<typeof rpcReturning>) =>
  act(async () => {
    root.render(<KnowledgeLists rpc={rpc} />);
  });
const press = (label: string) =>
  act(async () => {
    buttons(label)[0]?.click();
  });
const buttons = (label: string) =>
  Array.from(container.querySelectorAll("button")).filter((b) => b.textContent === label);

describe("KnowledgeLists", () => {
  it("offers review on someone else's list, not on your own", async () => {
    await show(rpcReturning([row(), row({ id: "x", created_by_me: true })]));
    expect(buttons("Mark reviewed")).toHaveLength(1);
    expect(container.textContent).toContain("Another person must review it");
  });

  it("calls the step that matches the list and reads again", async () => {
    const rpc = rpcReturning([row({ lifecycle: "APPROVED", can_activate: true })]);
    await show(rpc);
    await press("Use for WhatsApp");
    expect(rpc).toHaveBeenCalledWith("whatsapp_admin_activate_intelligence_knowledge_v1", {
      p_snapshot_id: "8b000000-0000-4000-8000-000000000001",
    });
    expect(
      rpc.mock.calls.filter(([n]) => n === "whatsapp_list_intelligence_knowledge_v1"),
    ).toHaveLength(2);
  });

  it("says why a step failed", async () => {
    await show(
      rpcReturning([row({ lifecycle: "REVIEWED" })], {
        whatsapp_approve_intelligence_knowledge_snapshot: "internal staff authority required",
      }),
    );
    await press("Approve");
    expect(container.querySelector('[role="alert"]')?.textContent).toContain(
      "internal staff authority required",
    );
  });

  it("says when Core does not have the list yet", async () => {
    await show(
      rpcReturning(null, {
        whatsapp_list_intelligence_knowledge_v1: "Could not find the function",
      }),
    );
    expect(container.textContent).toContain("not available yet");
  });
});
