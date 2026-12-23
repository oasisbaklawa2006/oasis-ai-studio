import { describe, expect, it } from "vitest";
import {
  approvalInboxPathForDraft,
  filterApprovalItemsByDraftId,
  productBuilderDraftReceiptPath,
} from "./draftReceiptNavigation";

describe("draft receipt navigation", () => {
  it("builds the governed builderDraft receipt URL using target product id when present", () => {
    expect(
      productBuilderDraftReceiptPath(
        "5faca86c-6cb3-4d83-9a4e-5c27385ae407",
        "691aeeaf-0344-4640-96a4-f30726864505",
      ),
    ).toBe(
      "/products/691aeeaf-0344-4640-96a4-f30726864505?builderDraft=5faca86c-6cb3-4d83-9a4e-5c27385ae407",
    );
  });

  it("uses /products/new when the draft targets a create (no product id yet)", () => {
    expect(productBuilderDraftReceiptPath("draft-1", null)).toBe(
      "/products/new?builderDraft=draft-1",
    );
  });

  it("filters inbox rows by draft id, not target_record_id", () => {
    const rows = [
      { id: "5faca86c-6cb3-4d83-9a4e-5c27385ae407", target: "691aeeaf" },
      { id: "other-draft", target: "691aeeaf" },
    ];
    expect(
      filterApprovalItemsByDraftId(rows, "5faca86c-6cb3-4d83-9a4e-5c27385ae407").map((r) => r.id),
    ).toEqual(["5faca86c-6cb3-4d83-9a4e-5c27385ae407"]);
    expect(filterApprovalItemsByDraftId(rows, "691aeeaf")).toEqual([]);
  });

  it("exposes a stable approvals filter link for a draft primary key", () => {
    expect(approvalInboxPathForDraft("5faca86c-6cb3-4d83-9a4e-5c27385ae407")).toBe(
      "/approvals?draftId=5faca86c-6cb3-4d83-9a4e-5c27385ae407",
    );
  });
});
