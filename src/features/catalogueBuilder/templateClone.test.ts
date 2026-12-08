import { describe, expect, it } from "vitest";
import { diffAgainstTemplate, planTemplateClone, summarizeDiff } from "./templateClone";

const item = (product_id: string, sort_order: number, is_featured = false) => ({
  product_id,
  sort_order,
  is_featured,
});

describe("planTemplateClone (fail-closed)", () => {
  const items = [item("b", 1), item("a", 0, true)];

  it("clones an approved template as an ordered draft with a lock confirmation", () => {
    const plan = planTemplateClone({ title: "Eid", status: "published" }, items, {
      assetProtectionLockConfirmed: true,
    });
    expect(plan).toEqual({
      ok: true,
      title: "Copy of Eid",
      items: [
        { product_id: "a", sort_order: 0, is_featured: true },
        { product_id: "b", sort_order: 1, is_featured: false },
      ],
    });
  });

  it.each(["draft", "internal_review", "archived"] as const)("blocks a %s template", (status) => {
    const plan = planTemplateClone({ title: "T", status }, items, {
      assetProtectionLockConfirmed: true,
    });
    expect(plan).toMatchObject({ ok: false, reason: "template_not_approved" });
  });

  it("blocks an empty template and an unconfirmed lock", () => {
    expect(
      planTemplateClone({ title: "T", status: "published" }, [], {
        assetProtectionLockConfirmed: true,
      }),
    ).toMatchObject({ ok: false, reason: "template_empty" });
    expect(
      planTemplateClone({ title: "T", status: "published" }, items, {
        assetProtectionLockConfirmed: false,
      }),
    ).toMatchObject({ ok: false, reason: "asset_protection_lock_unconfirmed" });
  });

  it("carries only product membership and order — no overrides, shares or status", () => {
    const plan = planTemplateClone({ title: "T", status: "published" }, items, {
      assetProtectionLockConfirmed: true,
    });
    if (!plan.ok) throw new Error("expected ok");
    expect(Object.keys(plan.items[0]).sort()).toEqual(["is_featured", "product_id", "sort_order"]);
  });
});

describe("diffAgainstTemplate", () => {
  it("marks added, removed, moved and featured changes", () => {
    const template = [item("a", 0), item("b", 1), item("c", 2)];
    const current = [item("b", 0), item("a", 1), item("d", 2), item("c", 3, true)];
    const { entries, counts } = diffAgainstTemplate(template, current);
    const marker = (id: string) => entries.find((e) => e.product_id === id)?.marker;
    expect(marker("d")).toBe("added");
    expect(marker("b")).toBe("moved");
    expect(marker("a")).toBe("moved");
    expect(counts.added).toBe(1);
  });

  it("reports removed products and an unchanged clone", () => {
    const template = [item("a", 0), item("b", 1)];
    expect(diffAgainstTemplate(template, [item("a", 0)]).counts.removed).toBe(1);
    const same = diffAgainstTemplate(template, template);
    expect(same.counts.unchanged).toBe(2);
    expect(same.counts.added + same.counts.removed + same.counts.moved).toBe(0);
  });
});

describe("summarizeDiff", () => {
  it("returns only non-zero markers in display order with labels", () => {
    const rows = summarizeDiff({
      added: 2,
      removed: 0,
      moved: 1,
      featured_changed: 0,
      unchanged: 9,
    });
    expect(rows.map((r) => [r.marker, r.count])).toEqual([
      ["added", 2],
      ["moved", 1],
    ]);
    expect(rows[0].label).toBe("+ Added");
    expect(
      summarizeDiff({ added: 0, removed: 0, moved: 0, featured_changed: 0, unchanged: 3 }),
    ).toEqual([]);
  });
});
