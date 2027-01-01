import { buildCanonicalProductVariantHierarchy } from "../productVariantHierarchyCanonical";

type Props = {
  form: Record<string, unknown>;
};

const SCOPE_LABEL: Record<string, string> = {
  product_sku: "Single product",
  explicit_variant_graph: "Has variant links",
};

const LEVEL_LABEL: Record<string, string> = {
  basis_product: "Main product",
  sellable_sku: "This SKU",
  variant_option: "Variant (flavour, size or pack)",
  composition_child: "Item inside a BOM or hamper",
};

export function ProductVariantHierarchyPanel({ form }: Props) {
  const canonical = buildCanonicalProductVariantHierarchy(form);

  return (
    <div className="card-elevated p-4 space-y-3">
      <h3 className="font-medium">Product / variant hierarchy</h3>
      <p className="text-xs text-muted-foreground">
        Shows how this SKU relates to other products. Only an admin can change these links. Cartons
        and packs are not variants.
      </p>

      <dl className="grid sm:grid-cols-2 gap-2 text-sm">
        <div>
          <dt className="text-muted-foreground text-xs">Type</dt>
          <dd>{SCOPE_LABEL[canonical.scope] ?? "Product"}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground text-xs">SKU</dt>
          <dd>{canonical.sku ?? "—"}</dd>
        </div>
      </dl>

      <ol className="space-y-2 text-sm">
        {canonical.nodes.map((node) => (
          <li
            key={node.level}
            className="flex flex-wrap items-baseline gap-x-2 gap-y-1 border-b border-border/50 pb-2 last:border-0"
          >
            <span className="font-medium">{LEVEL_LABEL[node.level] ?? node.label}</span>
            {node.present ? (
              <span className="text-muted-foreground">
                {node.sku ?? node.productId ?? "present"}
                {node.variantKey ? ` · key ${node.variantKey}` : ""}
              </span>
            ) : (
              <span className="text-muted-foreground">not set</span>
            )}
          </li>
        ))}
      </ol>

      {canonical.validation.errors.length > 0 && (
        <div className="rounded-md border border-destructive/40 bg-destructive/5 p-2 text-xs text-destructive">
          {canonical.validation.errors.join(" · ")}
        </div>
      )}
      {canonical.validation.warnings.length > 0 && (
        <div className="rounded-md border border-warning/40 bg-warning/10 p-2 text-xs text-warning dark:text-warning">
          {canonical.validation.warnings.join(" · ")}
        </div>
      )}

      <p className="text-xs text-muted-foreground">
        Items inside a BOM or hamper are not variants.
      </p>
    </div>
  );
}
