import { renderToStaticMarkup } from "react-dom/server";
import { StaticRouter } from "react-router-dom/server";
import { expect, it, vi } from "vitest";
import Dashboard from "./Dashboard";

const auth = vi.hoisted(() => ({ roles: ["owner"], loading: false, rolesLoading: false }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => auth }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

function renderDashboard() {
  return renderToStaticMarkup(
    <StaticRouter location="/">
      <Dashboard />
    </StaticRouter>,
  );
}

it("shows reachable workspace shortcuts and excludes unavailable modules", () => {
  const dashboard = renderDashboard();
  for (const route of ["/products/new/fast", "/products/new", "/media", "/catalogues"]) {
    expect(dashboard).toContain(`href="${route}"`);
  }
  for (const route of ["/hampers", "/labels", "/label-queue"]) {
    expect(dashboard).not.toContain(`href="${route}"`);
  }
});

it("hides shortcut actions while role permissions load", () => {
  auth.rolesLoading = true;
  try {
    expect(renderDashboard()).not.toContain("Quick actions");
  } finally {
    auth.rolesLoading = false;
  }
});
