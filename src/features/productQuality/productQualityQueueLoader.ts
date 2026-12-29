import {
  fetchProductAuthorityBundle,
  fetchProductsForMasterList,
} from "@/features/productMaster/productListFetch";
import {
  buildProductQualityQueue,
  type ProductQualityQueueRow,
} from "@/features/productQuality/productQualityQueue";
import type { ProductAuthorityBundle } from "@/features/readiness/productReadinessSnapshot";

function relatedRowsForProduct<T>(
  byProduct: Record<string, T[] | undefined>,
  productId: string,
): T[] {
  if (!Object.hasOwn(byProduct, productId)) return [];
  const rows = Reflect.get(byProduct, productId);
  return Array.isArray(rows) ? rows : [];
}

export async function loadProductQualityQueue(): Promise<ProductQualityQueueRow[]> {
  const { products, error } = await fetchProductsForMasterList({ showArchived: false });
  if (error) throw new Error(error);

  const bundle = await fetchProductAuthorityBundle();
  // A failed price or photo read would show every product as missing one.
  if (bundle.hadErrors) {
    throw new Error("Could not read prices, photos or MOQ rules. Refresh to try again.");
  }
  const mediaByProduct = bundle.mediaByProduct;
  const pricingByProduct = bundle.pricingByProduct;
  const moqByProduct = bundle.moqByProduct;

  const bundlesByProduct = new Map<string, Partial<ProductAuthorityBundle>>();

  for (const product of products) {
    const id = product.id;
    bundlesByProduct.set(id, {
      productMediaRows: relatedRowsForProduct(mediaByProduct, id),
      pricingRows: relatedRowsForProduct(pricingByProduct, id),
      moqRows: relatedRowsForProduct(moqByProduct, id),
    });
  }

  return buildProductQualityQueue({
    // Whole rows: the queue reads is_active, weights, HSN and GST from them.
    products,
    labelRows: bundle.labelRows,
    bundlesByProduct,
    includeClean: true,
  });
}

export type { ProductQualityIssue } from "@/features/productQuality/productQualityQueue";
