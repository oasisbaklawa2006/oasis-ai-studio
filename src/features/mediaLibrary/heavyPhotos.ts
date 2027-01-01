/** Product main photos that are still heavy PNG or JPEG files, brought in as WebP to replace. */
import { addToLibrary, createFolder, type Library } from "./library";
import { type PickableProduct, productLabel } from "./suggestProduct";

export const REPLACE_LABEL = "replace-main-photo";
const FOLDER = "Heavy product photos";

export type PhotoProduct = PickableProduct & {
  hero_image_url: string | null;
  image_url: string | null;
};

const urlOf = (product: PhotoProduct) =>
  product.hero_image_url?.trim() || product.image_url?.trim() || "";

/** Named by product code first, so attaching fills the right product in. */
const titleOf = (product: PhotoProduct) =>
  `${product.sku ?? ""} ${productLabel(product)}`.trim().slice(0, 200);

/** True for a web address whose file is a PNG or JPEG. */
function isHeavy(url: string): boolean {
  const address = url.toLowerCase();
  const path = address.split(/[?#]/, 1)[0];
  return (
    address.startsWith("https:") && [".png", ".jpg", ".jpeg"].some((end) => path.endsWith(end))
  );
}

export function heavyPhotos(products: PhotoProduct[], library: Library): PhotoProduct[] {
  const brought = new Set(
    library.assets.filter((a) => a.labels.includes(REPLACE_LABEL)).map((a) => a.title),
  );
  return products.filter((product) => isHeavy(urlOf(product)) && !brought.has(titleOf(product)));
}

export async function bringIn(
  products: PhotoProduct[],
  library: Library,
  onDone: (done: number) => void,
): Promise<string[]> {
  const folderId =
    library.folders.find((folder) => folder.name === FOLDER)?.id ?? (await createFolder(FOLDER));
  const failed: string[] = [];
  for (const [index, product] of products.entries()) {
    try {
      const response = await fetch(urlOf(product));
      if (!response.ok) throw new Error(`The photo answered ${response.status}`);
      const blob = await response.blob();
      const name = urlOf(product).split(/[?#]/)[0].split("/").pop() ?? "photo";
      await addToLibrary(new File([blob], name, { type: blob.type }), {
        folderId,
        lossless: false,
        title: titleOf(product),
        labels: [REPLACE_LABEL],
      });
    } catch {
      failed.push(titleOf(product));
    }
    onDone(index + 1);
  }
  return failed;
}
