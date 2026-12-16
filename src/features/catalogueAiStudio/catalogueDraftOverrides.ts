import type { CatalogueDraftContent, CatalogueDraftPrompts } from "./catalogueDraftTypes";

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
