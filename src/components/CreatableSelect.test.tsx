import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CreatableSelect } from "./CreatableSelect";

vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);

const options = [
  { v: "TIN", label: "Silver Tin" },
  { v: "RBOX", label: "Rigid Box" },
];

let root: Root | null = null;
let host: HTMLElement | null = null;

async function mount(value: string, placeholder?: string) {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => {
    root?.render(
      <CreatableSelect
        value={value}
        onChange={() => undefined}
        options={options}
        ariaLabel="Packaging"
        placeholder={placeholder}
      />,
    );
  });
  return host.querySelector<HTMLButtonElement>('[role="combobox"]');
}

afterEach(async () => {
  await act(async () => {
    root?.unmount();
  });
  host?.remove();
  root = null;
  host = null;
});

describe("CreatableSelect", () => {
  it("renders the selected option label on an accessible combobox", async () => {
    const trigger = await mount("RBOX");
    expect(trigger?.getAttribute("aria-label")).toBe("Packaging");
    expect(trigger?.textContent).toBe("Rigid Box");
  });

  it("shows the placeholder when nothing is selected", async () => {
    const trigger = await mount("", "Pick packaging");
    expect(trigger?.textContent).toBe("Pick packaging");
  });
});
