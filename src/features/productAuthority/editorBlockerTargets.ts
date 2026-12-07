import type { ProductEditTab } from "./productEditTabs";

/** Local editor destinations for blockers with an actionable Studio requirement. */
export function editorBlockerTarget(
  message: string,
): { tab: ProductEditTab; field: string } | null {
  const rules = [
    [/^Product name$/, "identity", "product-name"],
    [/^(Product class|Internal \/ not-for-sale)/, "identity", "product-class"],
    [/^Product type or category$/, "identity", "product-type"],
    [/^Main department$/, "identity", "main-department"],
    [/^Production department$/, "identity", "production-department"],
    [/^SKU(?:$| invalid)/, "identity", "sku"],
    [/^Packaging missing$/, "identity", "sku-packaging"],
    [/^Hero image missing$/, "media", "hero"],
    [/^Private label MOQ (?:&|and)/, "private_label", "private-moq"],
    [/^Channel MOQ missing/, "channels", "channel-moq"],
    [/^MOQ UOM required/, "uom", "moq-uom"],
    [/^(?:Structured )?MOQ value/, "uom", "moq-value"],
    [/^MOQ rule type/, "uom", "moq-rule"],
    [/^Increment UOM/, "uom", "increment-uom"],
    [/^Lead time/, "uom", "lead-time"],
    [/^MRP missing$/, "compliance", "mrp"],
    [/^B2B price missing$/, "compliance", "b2b-price"],
    [/^Export price missing$/, "compliance", "export-price"],
    [/^Product Truth .* below/, "product_truth", "truth"],
  ] as const;
  const match = rules.find(([pattern]) => pattern.test(message));
  return match ? { tab: match[1], field: match[2] } : null;
}
