import { beforeEach, describe, expect, it, vi } from "vitest";
import { clearPdfHeroImages } from "./clearPdfHeroImages";

const db = vi.hoisted(() => ({
  media: { data: [{ id: "m" }] as unknown, error: null as null | { message: string } },
  products: {
    data: [{ id: "p1" }, { id: "p2" }] as unknown,
    error: null as null | { message: string },
  },
  updated: [] as string[],
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (table: "products" | "product_media") => ({
      select: () => ({
        ilike: async () => ({
          data: [
            { id: "p1", hero_image_url: "a/_pdf_pages/1" },
            { id: "p2", hero_image_url: "a/_pdf_pages/2" },
          ],
          error: null,
        }),
      }),
      update: () => ({
        in: () => ({
          select: async () => {
            db.updated.push(table);
            return table === "products" ? db.products : db.media;
          },
        }),
      }),
    }),
  },
}));

describe("clearing PDF-page hero photos", () => {
  beforeEach(() => {
    db.updated = [];
    db.media = { data: [{ id: "m1" }, { id: "m2" }], error: null };
    db.products = { data: [{ id: "p1" }, { id: "p2" }], error: null };
  });
  it("reports the number that really changed", async () => {
    db.products = { data: [{ id: "p1" }], error: null };
    await expect(clearPdfHeroImages()).resolves.toEqual({ cleared: 1, found: 2 });
  });
  it("fails and leaves heroes alone when marking the media is refused", async () => {
    db.media = { data: null, error: { message: "403" } };
    await expect(clearPdfHeroImages()).rejects.toThrow("403");
    expect(db.updated).toEqual(["product_media"]);
  });
  it("fails when the hero update changes nothing", async () => {
    db.products = { data: [], error: null };
    await expect(clearPdfHeroImages()).rejects.toThrow(/not saved/i);
  });
});
