import { DRAFT_INPUT_COLUMNS } from "./catalogueContentGenerators";
import { READINESS_INPUT_COLUMNS } from "./catalogueProductReadiness";

/**
 * Columns Catalogue Product Studio loads for every product. It is derived from what the
 * readiness calculator and draft generators actually read, so a column can never be silently
 * left out of the query (which would show a saved value as blank and depress the score).
 *
 * `b2b_price` is not a real column: the real column is `price_b2b` (mapped back to `b2b_price`
 * at the query boundary). `image_url` is likewise omitted; `hero_image_url` is the real column.
 */
const FIELD_TO_COLUMN = new Map<string, string>([["b2b_price", "price_b2b"]]);

/** Extra columns the Studio UI itself shows or filters on (not read by readiness). */
const STUDIO_UI_COLUMNS = [
  "id",
  "media_status",
  "product_class",
  "main_department",
  "packaging_code",
  "cbm",
];

export const CATALOGUE_STUDIO_PRODUCT_COLUMNS: string[] = [
  ...new Set([
    ...STUDIO_UI_COLUMNS,
    ...[...READINESS_INPUT_COLUMNS, ...DRAFT_INPUT_COLUMNS].map((c) => FIELD_TO_COLUMN.get(c) ?? c),
  ]),
];

export const CATALOGUE_STUDIO_PRODUCT_SELECT = CATALOGUE_STUDIO_PRODUCT_COLUMNS.join(", ");
