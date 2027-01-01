import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FromLibrary } from "./FromLibrary";

const library = vi.hoisted(() => ({
  available: true,
  recordUse: vi.fn(),
}));

vi.mock("./library", () => ({
  useMediaLibraryAvailable: () => library.available,
  loadLibrary: async () => ({
    assets: [
      { id: "a1", title: "Tray", labels: [], mime_type: "image/webp", file_path: "a1.webp" },
      { id: "a2", title: "Clip", labels: [], mime_type: "video/mp4", file_path: "a2.mp4" },
    ],
    folders: [],
    uses: [],
  }),
  signPaths: async () => new Map(),
  fileFromLibrary: async () => new File(["x"], "tray.webp", { type: "image/webp" }),
  recordUse: library.recordUse,
}));

let root: Root;
let host: HTMLDivElement;

const find = (label: string) =>
  Array.from(document.querySelectorAll("button")).find(
    (one) => (one.getAttribute("aria-label") ?? String(one.textContent).trim()) === label,
  );

const show = async (onPicked: (file: File) => Promise<boolean>) => {
  await act(async () => {
    root.render(<FromLibrary productId="p1" mediaType="hero_image" onPicked={onPicked} />);
  });
};

const click = async (label: string) => {
  const button = find(label);
  if (!button) throw new Error(`Missing button ${label}`);
  await act(async () => {
    button.click();
  });
};

describe("From Media Library", () => {
  beforeEach(() => {
    library.available = true;
    library.recordUse.mockReset();
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    host.remove();
  });

  it("is not offered when there is no library", async () => {
    library.available = false;
    await show(async () => true);
    expect(document.querySelector("button")).toBeNull();
  });

  it("offers photos only, hands the chosen one to the upload and notes the use", async () => {
    const onPicked = vi.fn(async (_file: File) => true);
    await show(onPicked);
    await click("From Media Library");
    expect(find("Use Clip")).toBeUndefined();
    await click("Use Tray");
    expect(onPicked.mock.calls[0][0].name).toBe("tray.webp");
    expect(library.recordUse).toHaveBeenCalledWith("a1", "p1", "hero_image");
  });

  it("notes nothing when the upload is refused", async () => {
    await show(async () => false);
    await click("From Media Library");
    await click("Use Tray");
    expect(library.recordUse).not.toHaveBeenCalled();
  });
});
