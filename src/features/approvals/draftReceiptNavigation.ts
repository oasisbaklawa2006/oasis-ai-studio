/** Deep-link into the Full Editor draft receipt surface (PR #339 / QA builder inspection). */
export function productBuilderDraftReceiptPath(
  draftId: string,
  targetRecordId: string | null | undefined,
): string {
  const productSegment = targetRecordId?.trim() ? targetRecordId.trim() : "new";
  return `/products/${encodeURIComponent(productSegment)}?builderDraft=${encodeURIComponent(draftId)}`;
}

/** Optional inbox filter from `?draftId=` — matches draft primary key, not target product id. */
export function filterApprovalItemsByDraftId<T extends { id: string }>(
  items: readonly T[],
  draftId: string | null | undefined,
): T[] {
  const needle = draftId?.trim();
  if (!needle) return [...items];
  return items.filter((item) => item.id === needle);
}

export function approvalInboxPathForDraft(draftId: string): string {
  return `/approvals?draftId=${encodeURIComponent(draftId)}`;
}
