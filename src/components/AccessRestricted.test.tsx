import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { expect, it } from "vitest";
import { AccessRestricted } from "./AccessRestricted";

it("gives a restricted page its heading", async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  const host = document.createElement("div");
  const root = createRoot(host);
  await act(async () => {
    root.render(
      <MemoryRouter>
        <AccessRestricted />
      </MemoryRouter>,
    );
  });
  expect(host.querySelector("h1")?.textContent).toBe("Access restricted");
  await act(async () => {
    root.unmount();
  });
});
