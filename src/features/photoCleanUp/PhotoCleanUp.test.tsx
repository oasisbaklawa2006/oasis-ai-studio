import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PhotoCleanUp } from "./PhotoCleanUp";
import { requestPhotoCleanUp } from "./photoCleanUpClient";

const mocks = vi.hoisted(() => ({
  permission: vi.fn<() => boolean | null | "error">(),
  session: vi.fn(),
}));
vi.mock("@/features/studioAccess/useAiUsePermission", () => ({
  useAiUsePermission: mocks.permission,
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { auth: { getSession: mocks.session } },
}));

const PRODUCT = "7c000000-0000-4000-8000-000000000001";
const photo = () =>
  new File([new Uint8Array([0xff, 0xd8, 0xff, 1])], "tray.jpg", { type: "image/jpeg" });
const answer = (
  status = 200,
  body: unknown = { mimeType: "image/png", imageBase64: btoa("clean"), model: "m" },
) => vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status }));

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.stubEnv("VITE_SUPABASE_URL", "https://core.example");
  vi.stubEnv("VITE_SUPABASE_PUBLISHABLE_KEY", "public");
  mocks.permission.mockReturnValue(true);
  mocks.session.mockResolvedValue({ data: { session: { access_token: "token" } }, error: null });
  vi.stubGlobal(
    "URL",
    Object.assign(URL, { createObjectURL: () => "blob:photo", revokeObjectURL: vi.fn() }),
  );
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => {
    root.unmount();
  });
  container.remove();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const button = (label: string) => {
  const found = Array.from(container.querySelectorAll("button")).find(
    (b) => String(b.textContent).trim() === label,
  );
  if (!found) throw new Error(`Missing button ${label}`);
  return found;
};
const render = (onUse = vi.fn(), productId = PRODUCT) =>
  act(async () => {
    root.render(
      <PhotoCleanUp
        photo={photo()}
        photoUrl="blob:photo"
        productId={productId}
        disabled={false}
        onUse={onUse}
      />,
    );
  });

const settled = () =>
  vi.waitFor(async () => {
    await act(async () => undefined);
    expect(button("Clean up with AI").disabled).toBe(false);
  });

describe("requestPhotoCleanUp", () => {
  it("sends only the photo, the product and the chosen clean-ups", async () => {
    const fetch = answer();
    vi.stubGlobal("fetch", fetch);
    const result = await requestPhotoCleanUp(photo(), PRODUCT, ["lighting_balance"]);
    expect(result).toMatchObject({ ok: true });
    if (result.ok)
      expect([result.file.name, result.file.type]).toEqual(["ai-clean-tray.png", "image/png"]);
    const [url, init] = fetch.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://core.example/functions/v1/product-photo-ai");
    expect(Object.keys(JSON.parse(String(init.body))).sort()).toEqual([
      "imageBase64",
      "operations",
      "productId",
    ]);
  });

  it("explains a refusal and never invents a photo", async () => {
    for (const [status, words] of [
      [429, "limit"],
      [503, "not switched on"],
      [401, "access"],
      [502, "could not"],
    ] as const) {
      vi.stubGlobal("fetch", answer(status, { error: "x" }));
      const result = await requestPhotoCleanUp(photo(), PRODUCT, ["lighting_balance"]);
      expect(result.ok).toBe(false);
      if (result.ok === false) expect(result.reason).toContain(words);
    }
    vi.stubGlobal(
      "fetch",
      answer(200, { mimeType: "text/html", imageBase64: btoa("not an image") }),
    );
    expect((await requestPhotoCleanUp(photo(), PRODUCT, ["lighting_balance"])).ok).toBe(false);
  });

  it("refuses a photo the service cannot read, before any request", async () => {
    const fetch = answer();
    vi.stubGlobal("fetch", fetch);
    const gif = new File(["x"], "a.gif", { type: "image/gif" });
    expect((await requestPhotoCleanUp(gif, PRODUCT, ["lighting_balance"])).ok).toBe(false);
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("PhotoCleanUp", () => {
  it("is not offered without AI access", async () => {
    mocks.permission.mockReturnValue(null);
    await render();
    expect(container.textContent).toBe("");
  });

  it("needs a product first", async () => {
    await render(vi.fn(), "");
    expect(button("Clean up with AI").disabled).toBe(true);
    expect(container.textContent).toContain("Select a product");
  });

  it("lets the result be used only after both photos were compared", async () => {
    vi.stubGlobal("fetch", answer());
    const onUse = vi.fn();
    await render(onUse);
    await act(async () => {
      button("Clean up with AI").click();
    });
    await settled();
    expect(container.querySelectorAll("img")).toHaveLength(2);
    expect(button("Submit cleaned photo").disabled).toBe(true);
    const confirm = container.querySelector<HTMLInputElement>('input[name="compared"]');
    await act(async () => confirm?.click());
    await act(async () => {
      button("Submit cleaned photo").click();
    });
    expect(onUse).toHaveBeenCalledOnce();
    expect((onUse.mock.calls[0][0] as File).name).toBe("ai-clean-tray.png");
  });

  it("shows the reason when it fails and offers no photo", async () => {
    vi.stubGlobal("fetch", answer(503, {}));
    await render();
    await act(async () => {
      button("Clean up with AI").click();
    });
    await settled();
    expect(container.querySelector('[role="alert"]')?.textContent).toContain("not switched on");
    expect(container.textContent).not.toContain("Submit cleaned photo");
  });
});
