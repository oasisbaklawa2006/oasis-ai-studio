import { useMemo, useState } from "react";
import type {
  CatalogueDraftContent,
  CatalogueDraftContentKey,
  CatalogueDraftPromptKey,
  CatalogueDraftPrompts,
} from "./catalogueDraftTypes";

export interface EditorState {
  productId: string;
  content: CatalogueDraftContent;
  prompts: CatalogueDraftPrompts;
}

export interface DraftOverrides {
  productId: string;
  content?: Partial<CatalogueDraftContent>;
  prompts?: Partial<CatalogueDraftPrompts>;
}

/** Overlay only local copy/prompt edits; never freeze or alter the server product record. */
export function applyDraftOverrides(
  base: EditorState,
  overrides: DraftOverrides | null,
): EditorState {
  if (overrides?.productId !== base.productId) return base;
  return {
    productId: base.productId,
    content: { ...base.content, ...overrides.content },
    prompts: { ...base.prompts, ...overrides.prompts },
  };
}

/** Persisted content and unsaved overrides remain independent of regenerated source truth. */
export function useCatalogueDraftOverrides(generated: EditorState | null) {
  const [draftBase, setDraftBase] = useState<EditorState | null>(null);
  const [dirtyFields, setDirtyFields] = useState<DraftOverrides | null>(null);
  const productId = generated?.productId;
  const editor = useMemo(() => {
    if (!generated) return null;
    const base = draftBase?.productId === generated.productId ? draftBase : generated;
    return applyDraftOverrides(base, dirtyFields);
  }, [generated, draftBase, dirtyFields]);

  function editContent(key: CatalogueDraftContentKey, value: string) {
    if (!productId) return;
    setDirtyFields((prev) => {
      const base: DraftOverrides = prev?.productId === productId ? prev : { productId };
      return { ...base, content: { ...base.content, [key]: value } };
    });
  }

  function editPrompt(key: CatalogueDraftPromptKey, value: string) {
    if (!productId) return;
    setDirtyFields((prev) => {
      const base: DraftOverrides = prev?.productId === productId ? prev : { productId };
      return { ...base, prompts: { ...base.prompts, [key]: value } };
    });
  }

  return { editor, setDraftBase, setDirtyFields, editContent, editPrompt };
}
