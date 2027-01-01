import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// P2-08: a production build does not serve screens that cannot do anything yet.
vi.mock("@/contexts/AuthContext", () => ({
  AuthProvider: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("@/components/ProtectedRoute", async () => {
  const { Outlet } = await vi.importActual<typeof import("react-router-dom")>("react-router-dom");
  return { ProtectedRoute: () => <Outlet /> };
});
vi.mock("@/components/AppLayout", async () => {
  const { Outlet } = await vi.importActual<typeof import("react-router-dom")>("react-router-dom");
  return { AppLayout: () => <Outlet /> };
});
vi.mock("@/components/RoleGate", () => ({ RoleGate: () => <p>registered screen</p> }));

import App from "./App";

vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);

const INACTIVE = [
  "/tags",
  "/hampers",
  "/ingredients",
  "/labels",
  "/label-queue",
  "/audit-log",
  "/catalogues/abc",
  "/catalogues/abc/proposal",
  "/testing",
  "/testing/pilot-readiness",
  "/testing/pilot-aliases",
];

let root: Root;
let host: HTMLDivElement;

async function open(path: string) {
  window.history.pushState({}, "", path);
  await act(async () => {
    root.render(<App />);
  });
}

const shows = (text: string) => vi.waitFor(() => expect(host.textContent).toContain(text));

describe("inactive screens", () => {
  beforeEach(() => {
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    host.remove();
    vi.unstubAllEnvs();
  });

  it.each(INACTIVE)("%s is not served in production", async (path) => {
    vi.stubEnv("DEV", false);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    await open(path);
    await shows("Oops! Page not found");
    expect(host.textContent).not.toContain("registered screen");
  });

  it.each(INACTIVE)("%s stays available in development", async (path) => {
    await open(path);
    await shows("registered screen");
  });

  it("keeps the working catalogue screen in production", async () => {
    vi.stubEnv("DEV", false);
    await open("/catalogues");
    await shows("registered screen");
  });
});
