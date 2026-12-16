import { describe, expect, it } from "vitest";
import { groupByStage, stageForRoute, subtitleForRoute } from "./workflowNav";

describe("workflowNav", () => {
  it("orders stages Create → Review → Studio → Admin and keeps every item", () => {
    const items = [
      { to: "/" },
      { to: "/settings" },
      { to: "/approvals" },
      { to: "/products" },
      { to: "/media" },
      { to: "/some/new/route" },
    ];
    const { home, groups } = groupByStage(items);
    expect(home).toEqual([{ to: "/" }]);
    expect(groups.map((g) => g.stage)).toEqual(["create", "review", "studio", "admin"]);
    expect(groups.flatMap((g) => g.items)).toHaveLength(items.length - 1);
    expect(groups[3].items.map((i) => i.to)).toContain("/some/new/route");
  });

  it("numbers only the stages that are visible, with no gaps", () => {
    const { groups } = groupByStage([{ to: "/products" }, { to: "/media" }, { to: "/settings" }]);
    expect(groups.map((g) => g.label)).toEqual([
      "1. Create / Intake",
      "2. Catalogue & Media Studio",
      "Admin & Setup",
    ]);
  });

  it("maps core routes to the expected stage and gives each a subtitle", () => {
    expect(stageForRoute("/products/new/fast")).toBe("create");
    expect(stageForRoute("/approvals")).toBe("review");
    expect(stageForRoute("/admin/catalogue-product-studio")).toBe("studio");
    for (const to of ["/products", "/approvals", "/media", "/settings"]) {
      expect(subtitleForRoute(to)).toBeTruthy();
    }
  });
});
