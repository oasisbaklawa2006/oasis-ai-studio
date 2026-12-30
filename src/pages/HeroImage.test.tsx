import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { makeHeroImage } from "@/features/heroImage/makeHeroImage";
import HeroImage from "./HeroImage";

vi.mock("@/features/heroImage/makeHeroImage", () => ({ makeHeroImage: vi.fn() }));

const file = (name: string) => new File(["x"], name, { type: "image/png" });
const host = document.createElement("div");
let root: ReturnType<typeof createRoot>;

async function choose(selector: string, chosen: File) {
  const input = host.querySelector<HTMLInputElement>(selector);
  if (!input) throw new Error(`Missing ${selector}`);
  Object.defineProperty(input, "files", { value: [chosen], configurable: true });
  await act(async () => {
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

async function makeFromTwoFiles() {
  await act(async () => {
    root.render(
      <MemoryRouter>
        <HeroImage />
      </MemoryRouter>,
    );
  });
  const buttonHtml = Array.from(host.querySelectorAll("button")).find(
    (button) => button.textContent === "Make hero image",
  ) as HTMLButtonElement;
  const lockedBeforeFiles = buttonHtml.matches(":disabled");
  expect(lockedBeforeFiles).toBe(true);
  await choose("#hero-photo", file("tray.png"));
  await choose("#hero-cutout", file("tray-cutout.png"));
  await act(async () => {
    buttonHtml.click();
  });
}

describe("Hero image", () => {
  beforeEach(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    Object.assign(URL, { createObjectURL: () => "blob:hero", revokeObjectURL: vi.fn() });
    document.body.appendChild(host);
    root = createRoot(host);
  });
  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    host.remove();
  });

  it("needs only the photo, and says so while the button is off", async () => {
    vi.mocked(makeHeroImage).mockResolvedValue({
      ok: true,
      files: [{ size: 3000, file: file("hero-3000.png") }],
    });
    await act(async () => {
      root.render(
        <MemoryRouter>
          <HeroImage />
        </MemoryRouter>,
      );
    });
    const hint = () => host.querySelector('[role="status"]')?.textContent;
    const buttonHtml = () =>
      Array.from(host.querySelectorAll("button")).find(
        (each) => each.textContent === "Make hero image",
      ) as HTMLButtonElement;
    expect(hint()).toBe("To start, choose the photo.");
    expect(buttonHtml().disabled).toBe(true);
    await choose("#hero-photo", file("tray.png"));
    expect(hint()).toBeUndefined();
    await act(async () => {
      buttonHtml().click();
    });
    expect(vi.mocked(makeHeroImage)).toHaveBeenLastCalledWith(expect.any(File), null);
    expect(host.textContent).toContain("The outline was found automatically.");
  });

  it("says why a photo was refused", async () => {
    vi.mocked(makeHeroImage).mockResolvedValue({ ok: false, problem: "The cut-out is empty." });
    await makeFromTwoFiles();
    expect(host.querySelector('[role="alert"]')?.textContent).toBe("The cut-out is empty.");
    expect(host.querySelectorAll("a[download]")).toHaveLength(0);
  });

  it("offers every size once the image is made", async () => {
    vi.mocked(makeHeroImage).mockResolvedValue({
      ok: true,
      files: [3000, 1600, 800, 400].map((size) => ({ size, file: file(`hero-${size}.png`) })),
    });
    await makeFromTwoFiles();
    const names = Array.from(host.querySelectorAll("a[download]"), (a) =>
      a.getAttribute("download"),
    );
    expect(names).toEqual([3000, 1600, 800, 400].map((size) => `hero-${size}.png`));
  });
});
