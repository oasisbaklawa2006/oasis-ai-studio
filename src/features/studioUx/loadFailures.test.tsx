import { act, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import CatalogueBuilder from "@/pages/CatalogueBuilder";
import CatalogueSourceIntake from "@/pages/CatalogueSourceIntake";
import Media from "@/pages/Media";

vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);

const h = vi.hoisted(() => ({ media: vi.fn(), batches: vi.fn(), collections: vi.fn() }));

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn(), message: vi.fn() } }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ roles: ["admin"] }) }));
vi.mock("@/features/catalogueDrafts/mediaDraftBoundary", () => ({
  IMAGE_MIME_TYPES: ["image/jpeg"],
  VIDEO_MIME_TYPES: ["video/mp4"],
  shouldStageMediaUpload: () => false,
  useCatalogueMediaWriteMode: () => ({ canMutate: true, writeMode: "direct" }),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (table: string) => ({
      select: () =>
        table === "product_media" ? { order: h.media } : Promise.resolve({ data: [] }),
    }),
  },
}));
vi.mock("@/features/catalogueSourceIntake/repository", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/catalogueSourceIntake/repository")>()),
  listCatalogueSourceBatches: h.batches,
}));
vi.mock("@/features/catalogueBuilder/collectionStore", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/catalogueBuilder/collectionStore")>()),
  listCollections: h.collections,
}));
vi.mock("@/features/productMaster/productListFetch", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  fetchProductsForMasterList: async () => ({ products: [], error: null }),
  fetchProductAuthorityBundle: async () => null,
}));

let host: HTMLDivElement;
let root: Root;

async function show(page: ReactElement) {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => {
    root.render(<MemoryRouter>{page}</MemoryRouter>);
  });
}

async function retry() {
  const button = Array.from(host.querySelectorAll("button")).find((b) => b.textContent === "Retry");
  await act(async () => {
    button?.click();
  });
}

afterEach(() => {
  act(() => {
    root.unmount();
  });
  host.remove();
});

describe("a list that cannot be read is not shown as empty", () => {
  it("media library", async () => {
    h.media.mockReset().mockResolvedValueOnce({ data: null, error: { message: "offline" } });
    h.media.mockResolvedValue({ data: [], error: null });
    await show(<Media />);
    expect(host.textContent).toContain("Could not load the media library.");
    expect(host.textContent).not.toContain("No media yet.");
    await retry();
    expect(host.textContent).toContain("No media yet.");
  });

  it("catalogue source intake", async () => {
    h.batches.mockReset().mockRejectedValueOnce(new Error("offline")).mockResolvedValue([]);
    await show(<CatalogueSourceIntake />);
    expect(host.textContent).toContain("Could not load the source batches.");
    expect(host.textContent).not.toContain("No catalogue source has been staged yet.");
    await retry();
    expect(host.textContent).toContain("No catalogue source has been staged yet.");
  });

  it("catalogue builder", async () => {
    h.collections.mockReset().mockRejectedValueOnce(new Error("offline")).mockResolvedValue([]);
    await show(<CatalogueBuilder />);
    expect(host.textContent).toContain("Could not load your collections.");
    expect(host.textContent).not.toContain("No collections yet.");
    await retry();
    expect(host.textContent).toContain("No collections yet.");
  });
});
