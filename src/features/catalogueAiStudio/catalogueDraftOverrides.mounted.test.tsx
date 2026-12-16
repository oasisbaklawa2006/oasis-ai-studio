import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import {
  type DraftProductInput,
  generateCatalogueDraftContent,
  generateCatalogueImagePrompts,
} from "./catalogueContentGenerators";
import { useCatalogueDraftOverrides } from "./catalogueDraftOverrides";
import { computeCatalogueProductReadiness } from "./catalogueProductReadiness";

vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);

function Harness({ product }: { product: DraftProductInput & { id: string } }) {
  const { editor, editContent, editPrompt, setDraftBase, setDirtyFields } =
    useCatalogueDraftOverrides({
      productId: product.id,
      content: generateCatalogueDraftContent(product),
      prompts: generateCatalogueImagePrompts(product),
    });
  const readiness = computeCatalogueProductReadiness(product);
  if (!editor) return null;
  return (
    <>
      <output data-testid="score">{readiness.score}</output>
      <output data-testid="carton">
        {readiness.categories.find((category) => category.key === "carton_packaging")?.state}
      </output>
      <output data-testid="title">{editor.content.catalogue_title}</output>
      <output data-testid="storage">{editor.content.storage_shelf_life_copy}</output>
      <output data-testid="prompt">{editor.prompts.hero_image_prompt}</output>
      <button
        type="button"
        onClick={() => {
          editContent("catalogue_title", "Unsaved title");
        }}
      >
        Edit title
      </button>
      <button
        type="button"
        onClick={() => {
          editPrompt("hero_image_prompt", "Unsaved prompt");
        }}
      >
        Edit prompt
      </button>
      <button
        type="button"
        onClick={() => {
          setDraftBase(editor);
          setDirtyFields(null);
        }}
      >
        Save
      </button>
    </>
  );
}

it("re-renders with fresh readiness and source facts without discarding unsaved copy or prompts", async () => {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const initial = {
    id: "coconut",
    product_name: "Coconut Durum",
    master_carton_qty: 10,
    carton_dimensions_cm: null,
  };
  const read = (id: string) => host.querySelector(`[data-testid="${id}"]`)?.textContent;
  try {
    await act(async () => {
      root.render(<Harness product={initial} />);
    });
    const score = Number(read("score"));
    expect(read("carton")).toBe("warn");
    await act(async () => {
      host.querySelectorAll("button")[0].click();
      host.querySelectorAll("button")[1].click();
    });
    const refreshed = {
      ...initial,
      carton_dimensions_cm: "L 40 cm × W 30 cm × H 20 cm",
      storage_instructions: "Keep dry",
    };
    await act(async () => {
      root.render(<Harness product={refreshed} />);
    });
    expect(read("carton")).toBe("pass");
    expect(Number(read("score"))).toBeGreaterThan(score);
    expect(read("title")).toBe("Unsaved title");
    expect(read("prompt")).toBe("Unsaved prompt");
    expect(read("storage")).toContain("Keep dry");
    await act(async () => {
      host.querySelectorAll("button")[2].click();
      root.render(<Harness product={{ ...refreshed, storage_instructions: "Keep cool" }} />);
    });
    expect(read("storage")).toContain("Keep dry");
    await act(async () => {
      root.render(<Harness product={{ ...initial, id: "other", product_name: "Other product" }} />);
    });
    expect(read("title")).not.toBe("Unsaved title");
    expect(read("prompt")).not.toBe("Unsaved prompt");
  } finally {
    await act(async () => {
      root.unmount();
    });
    host.remove();
  }
});
