import { IMAGE_MIME_TYPES, validateMediaFile } from "@/features/catalogueDrafts/mediaDraftBoundary";

/**
 * A new Fast Create draft has no canonical product ID. Until the governed
 * create-and-media association contract is established, refuse binary writes
 * rather than invent a product identity or persist a private URL as a public hero.
 */
export async function uploadFastCreateHero(file: File): Promise<string> {
  const validationError = validateMediaFile(file, IMAGE_MIME_TYPES);
  if (validationError) throw new Error(validationError);
  throw new Error(
    "A product record is required before submitting its photo for review. Use the media workspace after the product is approved.",
  );
}
