import { describe, expect, it } from "vitest";
import { editorBlockerTarget } from "./editorBlockerTargets";

describe("editor blocker destinations", () => {
  it.each([
    ["Product name", "identity", "product-name"],
    ["Packaging missing", "identity", "sku-packaging"],
    ["Hero image missing", "media", "hero"],
    ["MOQ UOM required when MOQ value is set", "uom", "moq-uom"],
    ["Private label MOQ and UOM required", "private_label", "private-moq"],
    ["Channel MOQ missing for b2b", "channels", "channel-moq"],
    ["MRP missing", "compliance", "mrp"],
    ["Product Truth 1/10 below 70% threshold", "product_truth", "truth"],
  ])("routes %s to its editor field", (message, tab, field) => {
    expect(editorBlockerTarget(message)).toEqual({ tab, field });
  });

  it("does not turn an external blocker into a local edit action", () => {
    expect(editorBlockerTarget("Central preview: SKU not mapped")).toBeNull();
  });
});
