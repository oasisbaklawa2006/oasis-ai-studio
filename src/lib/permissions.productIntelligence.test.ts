import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { canAccessPage } from "@/lib/permissions";

// Audit P3-05: the WhatsApp product knowledge tool is not a sales or designer screen.
describe("product intelligence access", () => {
  it.each(["owner", "admin", "product_manager", "catalogue_manager"] as const)(
    "admits %s",
    (role) => {
      expect(canAccessPage([role], "product_intelligence")).toBe(true);
    },
  );

  it.each(["sales", "designer", "catalogue_contributor"] as const)("refuses %s", (role) => {
    expect(canAccessPage([role], "product_intelligence")).toBe(false);
  });

  it("guards the route with that permission", () => {
    expect(readFileSync("src/App.tsx", "utf8")).toMatch(
      /path="\/admin\/product-intelligence"[\s\S]{0,120}<RoleGate page="product_intelligence">/,
    );
  });
});
