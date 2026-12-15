import { describe, expect, it } from "vitest";
import {
  emptyFastCreateDraft,
  FAST_CREATE_DRAFT_STORAGE_KEY,
  FAST_CREATE_PRODUCT_LINES,
  type FastCreateDraftSnapshot,
  fastCreateFormPatchFromDraft,
  fastCreateMissingDraftFields,
  fastCreateReadinessCategories,
  fastCreateReadinessScore,
  loadFastCreateDraft,
  validFastCreatePieceCount,
} from "./fastCreateDraft";

function misr15Draft(): FastCreateDraftSnapshot {
  return {
    ...emptyFastCreateDraft(),
    productName: "Misr 15",
    categoryKey: "ready_packs",
    saleType: "retail_ready_pack",
    packagingCode: "PAPERBOX",
    packagingLabel: "Printed Paper Box",
    qtyPerPack: "6",
    mrp: "450",
    b2bPrice: "",
    heroUrl: "https://x/hero.jpg",
    resolvedSku: "OAS-AS-BKL-ASS-PAPERBOX-0002",
  };
}

describe("fastCreateReadinessCategories — adaptive required fields", () => {
  it("retail ready pack requires packaging, qty per pack, MRP, hero", () => {
    const keys = fastCreateReadinessCategories(misr15Draft()).map((c) => c.key);
    expect(keys).toEqual(expect.arrayContaining(["packaging", "qty_per_pack", "mrp", "hero"]));
    expect(keys).not.toContain("b2b_price");
  });

  it("requires a positive whole piece count, never a fractional or mass value", () => {
    for (const invalid of [
      "",
      "0",
      "-1",
      "0.5",
      "6.25",
      "Infinity",
      "9007199254740992",
      "1e3",
      "0x10",
      "0b11",
      "6.0",
    ]) {
      expect(validFastCreatePieceCount(invalid)).toBe(false);
      const categories = fastCreateReadinessCategories({
        ...misr15Draft(),
        qtyPerPack: invalid,
      });
      expect(categories.find((c) => c.key === "qty_per_pack")?.state).toBe("missing");
    }
    expect(validFastCreatePieceCount(null)).toBe(false);
    expect(validFastCreatePieceCount(500)).toBe(false);
    expect(validFastCreatePieceCount({ value: 6 })).toBe(false);
    const malformed = fastCreateReadinessCategories({
      ...misr15Draft(),
      qtyPerPack: null as unknown as string,
    });
    expect(malformed.find((c) => c.key === "qty_per_pack")?.state).toBe("missing");
    expect(validFastCreatePieceCount("6")).toBe(true);
    expect(validFastCreatePieceCount("12")).toBe(true);
  });

  it("adds B2B price requirement when B2B is enabled", () => {
    const keys = fastCreateReadinessCategories({ ...misr15Draft(), b2bEnabled: true }).map(
      (c) => c.key,
    );
    expect(keys).toContain("b2b_price");
  });

  it("internal/BOM products require neither price, packaging, nor image", () => {
    const keys = fastCreateReadinessCategories({
      ...emptyFastCreateDraft(),
      saleType: "internal_bom",
    }).map((c) => c.key);
    expect(keys).not.toContain("mrp");
    expect(keys).not.toContain("packaging");
    expect(keys).not.toContain("hero");
  });

  it("export drafts flag export details as complete-in-Full-Editor, not blocking", () => {
    const categories = fastCreateReadinessCategories({
      ...emptyFastCreateDraft(),
      saleType: "export",
    });
    const exportCat = categories.find((c) => c.key === "export_fields");
    expect(exportCat?.state).toBe("warn");
  });

  it("complete Misr 15 draft scores at/above the catalogue threshold", () => {
    const categories = fastCreateReadinessCategories(misr15Draft());
    expect(fastCreateReadinessScore(categories)).toBeGreaterThanOrEqual(70);
  });

  it("empty draft scores as draft-only", () => {
    const categories = fastCreateReadinessCategories(emptyFastCreateDraft());
    expect(fastCreateReadinessScore(categories)).toBeLessThan(70);
  });
});

describe("fastCreateFormPatchFromDraft — Full Editor handoff", () => {
  it("carries name, class, sku, packaging, qty and prices without an unreviewed image", () => {
    const patch = fastCreateFormPatchFromDraft(misr15Draft());
    expect(patch.product_name).toBe("Misr 15");
    expect(patch.product_class).toBe("ready_pack");
    expect(patch.sku).toBe("OAS-AS-BKL-ASS-PAPERBOX-0002");
    expect(patch.packaging_code).toBe("PAPERBOX");
    expect(patch.pcs_per_pack).toBe("6");
    expect(patch.mrp).toBe("450");
    expect(patch).not.toHaveProperty("hero_image_url");
  });

  it("does not transfer a stale hidden piece count after changing sale type", () => {
    const switched = {
      ...misr15Draft(),
      saleType: "b2b_horeca" as const,
      qtyPerPack: "500",
    };
    // An earlier retail piece count remains in session but is now hidden.
    const patch = fastCreateFormPatchFromDraft(switched);
    expect(patch).not.toHaveProperty("pcs_per_pack");
    expect(String(patch.pack_size ?? "")).not.toContain("500 pcs");

    const suggestedValue = fastCreateFormPatchFromDraft({
      ...switched,
      suggestions: {
        formPatch: { pcs_per_pack: 500 },
      } as unknown as FastCreateDraftSnapshot["suggestions"],
    });
    expect(suggestedValue).not.toHaveProperty("pcs_per_pack");
  });

  it("removes an unrelated suggested piece label after a sale-type switch", () => {
    const patch = fastCreateFormPatchFromDraft({
      ...misr15Draft(),
      saleType: "b2b_horeca",
      qtyPerPack: "500",
      packagingLabel: null,
      suggestions: {
        formPatch: { pack_size: "6 pcs box", pcs_per_pack: 6 },
      } as unknown as FastCreateDraftSnapshot["suggestions"],
    });
    expect(patch).not.toHaveProperty("pcs_per_pack");
    expect(patch).not.toHaveProperty("pack_size");
  });

  it("does not discard unrelated weight labels without a verified piece count", () => {
    const patch = fastCreateFormPatchFromDraft({
      ...misr15Draft(),
      saleType: "b2b_horeca",
      qtyPerPack: "",
      packagingLabel: null,
      suggestions: {
        formPatch: { pack_size: "500 g pouch" },
      } as unknown as FastCreateDraftSnapshot["suggestions"],
    });
    expect(patch).not.toHaveProperty("pcs_per_pack");
    expect(patch.pack_size).toBe("500 g pouch");
  });

  it("never hands off a fractional piece quantity or fractional label", () => {
    const patch = fastCreateFormPatchFromDraft({ ...misr15Draft(), qtyPerPack: "0.5" });
    expect(patch).not.toHaveProperty("pcs_per_pack");
    expect(String(patch.pack_size ?? "")).not.toContain("0.5 pcs");
  });

  it("derives the label starter from pack data", () => {
    const patch = fastCreateFormPatchFromDraft(misr15Draft());
    expect(String(patch.pack_size)).toContain("6 pcs");
    expect(String(patch.pack_size)).toContain("Printed Paper Box");
  });

  it("operator-edited description overrides the generated one", () => {
    const patch = fastCreateFormPatchFromDraft({
      ...misr15Draft(),
      editedDescription: "My own words.",
    });
    expect(patch.description).toBe("My own words.");
  });

  it("omits blank prices instead of writing zeros", () => {
    const patch = fastCreateFormPatchFromDraft({ ...misr15Draft(), mrp: "", b2bPrice: "0" });
    expect(patch).not.toHaveProperty("mrp");
    expect(patch).not.toHaveProperty("b2b_price");
  });
});

describe("loadFastCreateDraft — malformed session payloads", () => {
  it("requires a deliberate product line and excludes the generic option", () => {
    const draft = emptyFastCreateDraft();
    expect(draft.categoryKey).toBe("");
    expect(FAST_CREATE_PRODUCT_LINES.map(({ key }) => key)).not.toContain("other");
    expect(fastCreateReadinessCategories(draft)).toContainEqual(
      expect.objectContaining({ key: "category", state: "missing" }),
    );
  });

  it.each(["other", "baklawa"])("asks to reconfirm legacy %s drafts", (categoryKey) => {
    sessionStorage.setItem(
      FAST_CREATE_DRAFT_STORAGE_KEY,
      JSON.stringify({ productName: "Existing draft", categoryKey, resolvedSku: "STALE" }),
    );
    try {
      expect(loadFastCreateDraft()).toMatchObject({
        productName: "Existing draft",
        categoryKey: "",
        resolvedSku: null,
      });
    } finally {
      sessionStorage.removeItem(FAST_CREATE_DRAFT_STORAGE_KEY);
    }
  });

  it("coerces non-string productName to empty string", () => {
    sessionStorage.setItem(
      FAST_CREATE_DRAFT_STORAGE_KEY,
      JSON.stringify({ productName: null, categoryKey: "baklawa" }),
    );
    expect(loadFastCreateDraft()?.productName).toBe("");
    sessionStorage.removeItem(FAST_CREATE_DRAFT_STORAGE_KEY);
  });
});

describe("product-first private media", () => {
  it("keeps hero missing for readiness but permits a complete product draft to be submitted", () => {
    const categories = fastCreateReadinessCategories(misr15Draft());
    expect(categories.find((c) => c.key === "hero")?.state).toBe("missing");
    expect(fastCreateMissingDraftFields(categories)).toEqual([]);
  });

  it("never restores a legacy unreviewed hero URL from session storage", () => {
    sessionStorage.setItem(
      FAST_CREATE_DRAFT_STORAGE_KEY,
      JSON.stringify({ ...misr15Draft(), categorySelected: true }),
    );
    try {
      expect(loadFastCreateDraft()?.heroUrl).toBeNull();
    } finally {
      sessionStorage.removeItem(FAST_CREATE_DRAFT_STORAGE_KEY);
    }
  });

  it("drops suggestion-supplied URLs in Full Editor handoff", () => {
    const patch = fastCreateFormPatchFromDraft({
      ...misr15Draft(),
      suggestions: {
        formPatch: { hero_image_url: "https://unreviewed/photo.jpg", image_url: "blob:local" },
      } as unknown as FastCreateDraftSnapshot["suggestions"],
    });
    expect(patch).not.toHaveProperty("hero_image_url");
    expect(patch).not.toHaveProperty("image_url");
  });
});
