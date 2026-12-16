import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, expect, it, vi } from "vitest";
import { useTaxonomyRequestOwner } from "./useTaxonomyRequestOwner";

vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
afterAll(() => vi.unstubAllGlobals());

it("rejects old creation results after return navigation, new requests, parent changes and unmount", async () => {
  let owner!: ReturnType<typeof useTaxonomyRequestOwner>;
  function Harness({ session, category }: { session: string; category: string }) {
    owner = useTaxonomyRequestOwner(session, category);
    return null;
  }
  const root = createRoot(document.createElement("div"));
  async function render(session: string, category: string) {
    await act(async () => {
      root.render(<Harness session={session} category={category} />);
    });
  }
  try {
    await render("a", "BKL");
    const first = owner.begin("subcategory");
    expect(first?.isCurrent()).toBe(true);
    const second = owner.begin("subcategory");
    expect(first?.isCurrent()).toBe(false);
    const packaging = owner.begin("packaging");
    owner.updateCategory("DAT");
    expect(owner.begin("subcategory", "BKL")).toBeNull();
    expect(second?.isCurrent()).toBe(false);
    expect(packaging?.isCurrent()).toBe(true);
    await render("a", "DAT");
    await render("a", "BKL");
    expect(second?.isCurrent()).toBe(false);
    const current = owner.begin("subcategory");
    await render("b", "BKL");
    await render("a", "BKL");
    expect(current?.isCurrent()).toBe(false);
    expect(packaging?.isCurrent()).toBe(false);
    await render("new-1", "BKL");
    const newDraft = owner.begin("category");
    await render("new-2", "BKL");
    expect(newDraft?.isCurrent()).toBe(false);
    const valid = owner.begin("subcategory");
    await act(async () => {
      root.unmount();
    });
    expect(valid?.isCurrent()).toBe(false);
  } finally {
    await act(async () => {
      root.unmount();
    });
  }
});
