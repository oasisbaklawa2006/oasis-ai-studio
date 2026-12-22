import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ProductMediaUploader } from "./ProductMediaUploader";

/**
 * Hero controls open a native file picker: a click alone makes no network request.
 * These tests pin click -> picker -> change -> private staging upload -> review submission.
 */
const mocks = vi.hoisted(() => ({
  canMutate: true,
  upload: vi.fn(),
  submit: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
}));

vi.mock("sonner", () => ({ toast: { success: mocks.success, error: mocks.error } }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ roles: [] }) }));
vi.mock("@/features/mediaReadiness/mediaGovernanceDisplay", () => ({
  isTestingMediaGovernance: () => true,
}));
vi.mock("@/features/catalogueDrafts/mediaDraftBoundary", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/catalogueDrafts/mediaDraftBoundary")>()),
  useCatalogueMediaWriteMode: () => ({
    writeMode: mocks.canMutate ? "direct" : "readonly",
    canMutate: mocks.canMutate,
  }),
  uploadMediaFileToStorage: mocks.upload,
  submitMediaCatalogueDraft: mocks.submit,
}));
vi.mock("@/features/productAuthority/productMediaMutationAuthority", () => ({
  beginProductMediaOperation: () => 1,
  fetchProductMediaRows: () => Promise.resolve([]),
  getCachedProductMediaAuthority: () => null,
  publishProductMediaAuthority: vi.fn(),
  reconcileProductMediaAuthority: () => Promise.resolve(),
  refreshProductMediaAuthorityReadOnly: () => Promise.resolve(),
  subscribeToProductMediaAuthority: () => () => {},
}));

const CONTROLS = ["Upload", "From gallery", "Take photo"];
const host = document.createElement("div");
document.body.appendChild(host);
let root: ReturnType<typeof createRoot>;
let picked: HTMLInputElement[];

const button = (label: string) =>
  Array.from(host.querySelectorAll("button")).find((b) => `${b.textContent}`.trim() === label);

// input.click() bubbles a click event; record which file input each control opens.
host.addEventListener("click", (event) => {
  if (event.target instanceof HTMLInputElement && event.target.type === "file") {
    picked.push(event.target);
  }
});

async function render() {
  root = createRoot(host);
  await act(async () => {
    root.render(<ProductMediaUploader productId="p1" productSku="SKU-1" variant="hero-only" />);
  });
}

async function choose(label: string) {
  await act(async () => {
    button(label)?.click();
  });
  const input = picked.at(-1);
  if (!input) throw new Error(`${label} did not open a file picker`);
  Object.defineProperty(input, "files", {
    configurable: true,
    value: [new File(["x"], "hero.png", { type: "image/png" })],
  });
  await act(async () => {
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

beforeEach(() => {
  mocks.canMutate = true;
  for (const fn of [mocks.upload, mocks.submit, mocks.success, mocks.error]) fn.mockReset();
  mocks.upload.mockResolvedValue({ data: { path: "ok" }, error: null });
  mocks.submit.mockResolvedValue({ ok: true });
  picked = [];
});

afterEach(async () => {
  await act(async () => {
    root.unmount();
  });
});

describe("hero media controls", () => {
  it.each(CONTROLS)("%s stages a private upload and submits it for review", async (label) => {
    await render();
    await choose(label);
    expect(mocks.upload).toHaveBeenCalledOnce();
    expect(mocks.upload.mock.calls[0][0]).toMatch(/^products\/SKU-1\/submissions\/\d+-hero\.png$/);
    expect(mocks.submit).toHaveBeenCalledOnce();
    expect(mocks.error).not.toHaveBeenCalled();
    expect(mocks.success).toHaveBeenCalledOnce();
  });

  it("disables the controls while uploading, then re-enables them", async () => {
    let finish!: (value: unknown) => void;
    mocks.upload.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    await render();
    await choose("From gallery");
    expect(CONTROLS.map((label) => button(label)?.disabled)).toEqual([true, true, true]);
    await act(async () => {
      finish({ data: { path: "ok" }, error: null });
    });
    expect(CONTROLS.map((label) => button(label)?.disabled)).toEqual([false, false, false]);
  });

  it.each(CONTROLS)("%s shows an error and submits nothing when storage rejects", async (label) => {
    mocks.upload.mockResolvedValue({ data: null, error: new Error("row-level security") });
    await render();
    await choose(label);
    expect(mocks.error).toHaveBeenCalledOnce();
    expect(mocks.submit).not.toHaveBeenCalled();
    expect(button(label)?.disabled).toBe(false);
  });

  it("renders no hero controls without write authority", async () => {
    mocks.canMutate = false;
    await render();
    expect(CONTROLS.map(button)).toEqual([undefined, undefined, undefined]);
    expect(host.textContent).toContain("View only");
  });
});
