import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";
import Media from "./Media";

const mocks = vi.hoisted(() => ({ upload: vi.fn(), submit: vi.fn() }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ roles: [] }) }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock("@/features/catalogueDrafts/mediaDraftBoundary", () => ({
  IMAGE_MIME_TYPES: ["image/jpeg", "image/png"],
  buildStagingMediaPath: (folder: string, name: string) => `products/${folder}/submissions/${name}`,
  shouldStageMediaUpload: () => true,
  submitMediaCatalogueDraft: mocks.submit,
  uploadMediaFileToStorage: mocks.upload,
  useCatalogueMediaWriteMode: () => ({ canMutate: true, writeMode: "draft" }),
  validateMediaFile: () => null,
}));
vi.mock("@/features/photoCleanUp/PhotoCleanUp", () => ({
  PhotoCleanUp: ({ onUse }: { onUse: (file: File) => void }) => (
    <button
      type="button"
      onClick={() => onUse(new File(["b"], "ai-clean-tray.png", { type: "image/png" }))}
    >
      use cleaned
    </button>
  ),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (table: string) => ({
      select: () =>
        table === "product_media"
          ? { order: () => Promise.resolve({ data: [] }) }
          : Promise.resolve({ data: [{ id: "p1", product_name: "Midya", sku: "MID" }] }),
    }),
  },
}));

async function submitCleanedHero() {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  Object.assign(URL, { createObjectURL: () => "blob:photo", revokeObjectURL: vi.fn() });
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  const button = (label: string) =>
    Array.from(document.querySelectorAll("button")).find((b) => b.textContent?.trim() === label);
  const choose = (selector: string, value: string) =>
    act(async () => {
      const select = document.querySelector<HTMLSelectElement>(selector);
      if (!select) throw new Error(`Missing ${selector}`);
      select.value = value;
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
  try {
    await act(async () =>
      root.render(
        <MemoryRouter>
          <Media />
        </MemoryRouter>,
      ),
    );
    await act(async () => button("Add Media")?.click());
    await choose("#media-product", "p1");
    await choose('[aria-label="Media type"]', "hero_image");
    const gallery = document.querySelector<HTMLInputElement>('input[type="file"][multiple]');
    if (!gallery) throw new Error("Missing gallery input");
    Object.defineProperty(gallery, "files", {
      value: [new File(["a"], "tray.jpg", { type: "image/jpeg" })],
    });
    await act(async () => {
      gallery.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(mocks.upload).not.toHaveBeenCalled();
    await act(async () => button("use cleaned")?.click());
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
}

beforeEach(() => {
  vi.stubEnv("VITE_PRODUCT_PHOTO_AI_ENABLED", "true");
  mocks.upload.mockReset().mockResolvedValue({ data: {}, error: null });
  mocks.submit.mockReset().mockResolvedValue({ ok: true });
});

it("submits the original first and marks the cleaned photo as AI-edited", async () => {
  await submitCleanedHero();
  expect(
    mocks.submit.mock.calls.map(([, draft]) => [draft.type, draft.source, draft.requestedHero]),
  ).toEqual([
    ["raw_photo", "upload", false],
    ["hero_image", "ai_photo_cleanup", true],
  ]);
});

it("does not submit the cleaned photo when its original could not be saved", async () => {
  mocks.upload.mockResolvedValueOnce({ data: null, error: new Error("offline") });
  await submitCleanedHero();
  expect(mocks.submit).not.toHaveBeenCalled();
});
