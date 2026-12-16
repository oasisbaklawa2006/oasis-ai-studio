/** Three-lane readiness for the editor strip. Each action points at an exact field target id. */
export type ReadinessAction = { label: string; target: string; tab?: string };
export type ReadinessLane = {
  key: "catalogue" | "order_intake" | "factory";
  title: string;
  ready: boolean;
  actions: ReadinessAction[];
};

const filled = (v: unknown) => v !== null && v !== undefined && String(v).trim() !== "";
const positive = (v: unknown) => {
  const n = Number(String(v ?? ""));
  return Number.isFinite(n) && n > 0;
};

export function computeReadinessLanes(f: Record<string, unknown>): ReadinessLane[] {
  const cat: ReadinessAction[] = [];
  if (!filled(f.product_name))
    cat.push({ label: "Add product name", target: "product-name", tab: "identity" });
  if (!filled(f.product_class))
    cat.push({ label: "Pick product family", target: "product-class", tab: "identity" });
  if (!filled(f.sku)) cat.push({ label: "Generate SKU", target: "sku", tab: "identity" });
  if (!filled(f.description) && !filled(f.short_description))
    cat.push({ label: "Add description", target: "product-name", tab: "identity" });

  const ord: ReadinessAction[] = [];
  if (!filled(f.primary_uom))
    ord.push({ label: "Set primary unit", target: "primary-uom", tab: "uom" });
  if (!filled(f.primary_pack_type) || String(f.primary_pack_type) === "NA")
    if (String(f.product_class) !== "bulk_loose_product")
      ord.push({ label: "Choose primary pack", target: "primary-pack", tab: "uom" });
  if (!positive(f.moq_value)) ord.push({ label: "Set MOQ", target: "moq-value", tab: "uom" });

  const fac: ReadinessAction[] = [];
  if (!filled(f.main_department))
    fac.push({ label: "Pick main department", target: "main-department", tab: "identity" });
  if (f.main_department === "ready_goods_store" && !filled(f.production_department))
    fac.push({
      label: "Pick production department",
      target: "production-department",
      tab: "identity",
    });
  if (
    f.fixed_carton_required === true &&
    !(positive(f.carton_l_cm) && positive(f.carton_w_cm) && positive(f.carton_h_cm))
  )
    fac.push({
      label: "Set carton dimensions (cm)",
      target: "carton-dimensions",
      tab: "dimensions",
    });

  return [
    { key: "catalogue", title: "Catalogue ready", ready: cat.length === 0, actions: cat },
    { key: "order_intake", title: "Order-intake ready", ready: ord.length === 0, actions: ord },
    { key: "factory", title: "Factory ready", ready: fac.length === 0, actions: fac },
  ];
}
