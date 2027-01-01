/** Guesses which product a photo shows from its name. A guess is offered only when it is unique. */
export type PickableProduct = {
  id: string;
  product_name: string | null;
  name: string | null;
  sku: string | null;
};

export const productLabel = (product: PickableProduct) =>
  product.product_name?.trim() || product.name?.trim() || product.sku || product.id;

const words = (text: string) =>
  text
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);

export function suggestProduct(title: string, products: PickableProduct[]): string | null {
  const inTitle = words(title);
  const joined = ` ${inTitle.join(" ")} `;
  const bySku = products.filter((product) => {
    const sku = words(product.sku ?? "").join(" ");
    return sku.length >= 3 && joined.includes(` ${sku} `);
  });
  if (bySku.length === 1) return bySku[0].id;
  if (bySku.length > 1) return null;
  // Every word of the product's name appears in the photo's name; the longest name wins.
  const byName = products
    .map((product) => ({ id: product.id, name: words(productLabel(product)) }))
    .filter(({ name }) => name.length > 0 && name.every((word) => inTitle.includes(word)))
    .sort((a, b) => b.name.length - a.name.length);
  if (byName.length === 0) return null;
  return byName.length > 1 && byName[1].name.length === byName[0].name.length ? null : byName[0].id;
}
