import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import MediaReview from "./MediaReview";

const desk = vi.hoisted(() => ({
  fetch: vi.fn(),
  names: vi.fn(),
  reject: vi.fn(),
  approve: vi.fn(),
}));
vi.mock("@/features/mediaWorkspace/mediaReviewDesk", () => ({
  fetchMediaSubmissions: desk.fetch,
  fetchSubmissionProductNames: desk.names,
  rejectMediaSubmission: desk.reject,
  approveMediaSubmission: desk.approve,
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn(), warning: vi.fn() } }));
let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  vi.clearAllMocks();
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  desk.names.mockResolvedValue(new Map());
  desk.fetch.mockResolvedValue([
    {
      id: "fixture",
      status: "pending_approval",
      payload: { product_id: "canonical-id", file_url: "https://example.invalid/photo.png" },
    },
  ]);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});
async function render() {
  await act(async () =>
    root.render(
      <MemoryRouter>
        <MediaReview />
      </MemoryRouter>,
    ),
  );
}
function button(label: string) {
  return Array.from(container.querySelectorAll("button")).find((b) => b.textContent === label);
}
async function reason() {
  await act(async () => {
    const input = container.querySelector("input");
    if (!input) throw new Error("Missing rejection reason input");
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(
      input,
      "Wrong image",
    );
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
it("removes stale actionable rows on refresh failure and offers recovery", async () => {
  await render();
  await reason();
  desk.reject.mockResolvedValue({ ok: true });
  desk.fetch.mockRejectedValueOnce(new Error("offline"));
  await act(async () => button("Reject")?.click());
  expect(container.textContent).toContain("Check your connection");
  expect(button("Reject")).toBeUndefined();
  expect(button("Retry")).toBeDefined();
  await act(async () => button("Retry")?.click());
  expect(container.textContent).toContain("canonical-id");
  expect(container.textContent).not.toContain("Check your connection");
});
it("prevents duplicate actions before React rerenders", async () => {
  await render();
  await reason();
  let resolve!: (result: { ok: boolean }) => void;
  desk.reject.mockImplementation(
    () =>
      new Promise((r) => {
        resolve = r;
      }),
  );
  await act(async () => {
    button("Reject")?.click();
    button("Reject")?.click();
  });
  expect(desk.reject).toHaveBeenCalledTimes(1);
  await act(async () => resolve({ ok: true }));
});

it("does not reload or update state after unmounting mid-rejection", async () => {
  await render();
  await reason();
  let resolve!: (result: { ok: boolean }) => void;
  desk.reject.mockImplementation(
    () =>
      new Promise((r) => {
        resolve = r;
      }),
  );
  await act(async () => button("Reject")?.click());
  expect(desk.fetch).toHaveBeenCalledTimes(1);
  await act(async () => root.unmount());
  await act(async () => resolve({ ok: true }));
  expect(desk.fetch).toHaveBeenCalledTimes(1);
});

it("keeps private staging reviewable without offering unsupported approval", async () => {
  desk.fetch.mockResolvedValueOnce([
    {
      id: "private-fixture",
      status: "pending_approval",
      payload: {
        product_id: "canonical-id",
        storage_path: "products/fixture/submissions/photo.jpg",
      },
    },
  ]);
  await render();
  expect(container.textContent).toContain("verified publication from private staging");
  expect(button("Approve")).toBeUndefined();
  expect(button("Reject")).toBeDefined();
  expect(desk.approve).not.toHaveBeenCalled();
});

it("shows each cleaned photo its own original by reference, not by submission order", async () => {
  const cleaned = (id: string, original: string) => ({
    id,
    status: "pending_approval",
    payload: { product_id: id, source: "ai_photo_cleanup", original_draft_id: original },
  });
  desk.fetch.mockResolvedValue([
    cleaned("cleaned-a", "original-a"),
    cleaned("cleaned-b", "gone"),
    { id: "original-a", status: "approved", payload: { product_id: "original-a" } },
  ]);
  await render();
  expect(container.textContent).toContain("Original: Approved");
  expect(container.textContent).toContain("Its original submission was not found");
  expect(container.textContent).not.toContain("Product: original-a");
  const scroll = vi.fn();
  Element.prototype.scrollIntoView = scroll;
  await act(async () => button("Show the original")?.click());
  expect(container.querySelector("#media-submission-original-a")).not.toBeNull();
  await act(async () => button("Awaiting approval (2)")?.click());
  await act(async () => button("Show the original")?.click());
  expect(scroll).toHaveBeenCalledTimes(2);
});
it("shows the product's name instead of its id", async () => {
  desk.names.mockResolvedValue(new Map([["canonical-id", "Cashew Finger"]]));
  await render();
  expect(container.textContent).toContain("Cashew Finger");
  expect(container.textContent).not.toContain("canonical-id");
});
