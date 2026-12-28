import {
  fetchProductAuthorityBundle,
  fetchProductsForMasterList,
} from "@/features/productMaster/productListFetch";
import { groupRowsByProductId } from "@/features/readiness/productReadinessSnapshot";
import {
  buildProductQualityQueue,
  type ProductQualityQueueRow,
} from "@/features/productQuality/productQualityQueue";

export async function loadProductQualityQueue(): Promise<ProductQualityQueueRow[]> {
  const { products, error } = await fetchProductsForMasterList({ showArchived: false });
  if (error) throw new Error(error);

  const bundle = await fetchProductAuthorityBundle();
  const mediaByProduct = bundle.mediaByProduct;
  const pricingByProduct = bundle.pricingByProduct;
  const moqByProduct = bundle.moqByProduct;

  const bundlesByProduct: Record<
    string,
    {
      productMediaRows: (typeof mediaByProduct)[string];
      pricingRows: (typeof pricingByProduct)[string];
      moqRows: (typeof moqByProduct)[string];
    }
  > = {};

  for (const product of products) {
    const id = product.id;
    bundlesByProduct[id] = {
      productMediaRows: mediaByProduct[id] ?? [],
      pricingRows: pricingByProduct[id] ?? [],
      moqRows: moqByProduct[id] ?? [],
    };
  }

  return buildProductQualityQueue({
    products: products.map((p) => ({
      id: p.id,
      sku: p.sku,
      product_name: (p as { product_name?: string }).product_name ?? null,
      name: (p as { name?: string }).name ?? null,
    })),
    labelRows: bundle.labelRows,
    bundlesByProduct,
  });
}

export type { ProductQualityIssue } from "@/features/productQuality/productQualityQueue";