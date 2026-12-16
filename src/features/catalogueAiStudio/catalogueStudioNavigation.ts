/**
 * Maps a Catalogue Product AI Studio readiness category to the Full Editor tab that owns that
 * field, so a missing-field chip can deep-link to the right place. Tab ownership is defined in
 * fullEditorArchitecture.ts (Point 31 contract).
 */
import { readinessActionTargetId } from "@/features/catalogueAiStudio/catalogueProductReadiness";
import { fullEditorTabForReadinessCategory } from "@/features/productAuthority/fullEditorArchitecture";

/** Full Editor tab for a readiness category key — falls back to "identity" for any unknown key. */
export function fullEditorTabForCategory(categoryKey: string): string {
  return fullEditorTabForReadinessCategory(categoryKey);
}

/** Deep-link URL into the Full Editor, pre-selecting the tab that owns the given category. */
export function fullEditorDeepLink(
  productId: string,
  categoryKey: string,
  nextAction?: string | null,
): string {
  const focus = readinessActionTargetId(categoryKey, nextAction ?? null);
  // Carton dimensions live in the Shipping & Carton section.
  const tab =
    focus === "carton-dimensions" || focus === "carton-qty"
      ? "dimensions"
      : fullEditorTabForCategory(categoryKey);
  return `/products/${productId}?tab=${tab}${focus ? `&focus=${focus}` : ""}`;
}
