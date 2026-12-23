import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

type AliasClient = SupabaseClient<Database>;
export type ProductAliasInsertInput = {
  product_id: string;
  alias: string;
  canonical_name?: string;
  alias_type?: string;
  source?: string;
  language?: string | null;
  script?: string | null;
  is_active?: boolean;
  confidence_score?: number;
};
export function isAliasSchemaMismatchError(message: string | undefined): boolean {
  return (
    !!message &&
    /column.*\balias\b.*does not exist|could not find the 'alias'|unknown column.*alias/i.test(
      message,
    )
  );
}

/** Core refuses alias writes from accounts other than its admins, whatever Studio shows. */
const CORE_ALIAS_ERRORS: Array<[code: string, message: string]> = [
  ["ALIAS_WRITE_FORBIDDEN", "Core allows only admins to add aliases directly."],
  [
    "PRODUCT_ALIAS_COLLISION",
    "This alias already belongs to another product. Remove it there before adding it here.",
  ],
  ["INVALID_PRODUCT_ALIAS", "Aliases must be between 1 and 160 characters."],
  ["PRODUCT_NOT_FOUND", "Core no longer has this product. Refresh before saving."],
  ["AUTH_REQUIRED", "Your session has expired. Sign in again before saving."],
];

function describeCoreAliasError(message: string): string {
  return CORE_ALIAS_ERRORS.find(([code]) => message.includes(code))?.[1] ?? message;
}

/**
 * Adds an alias through Core's audited writer. Browsers hold SELECT only on product_aliases, so a
 * table insert is always denied. Core sets canonical_name from the product and returns the
 * existing row when the product already has the alias.
 */
export async function insertProductAlias(
  client: AliasClient,
  row: ProductAliasInsertInput,
): Promise<{ data: { id: string } | null; error: { message: string } | null }> {
  const productId = row.product_id.trim();
  const alias = row.alias.trim();
  if (!productId || !alias) {
    return { data: null, error: { message: "Product identity and alias are required." } };
  }
  try {
    const { data, error } = await client.rpc("upsert_product_alias_governed", {
      p_product_id: productId,
      p_alias: alias,
    });
    if (error) return { data: null, error: { message: describeCoreAliasError(error.message) } };
    if (!data?.id) {
      return { data: null, error: { message: "Alias save could not be confirmed." } };
    }
    return { data: { id: data.id }, error: null };
  } catch (error) {
    return {
      data: null,
      error: {
        message: error instanceof Error ? error.message : "Alias save could not be confirmed.",
      },
    };
  }
}
export type ProductAliasesQueryResult = {
  data: Array<Record<string, unknown>>;
  error: { message: string } | null;
};
export async function queryProductAliasesForProductsResult(
  client: AliasClient,
  productIds: string[],
): Promise<ProductAliasesQueryResult> {
  const ids = [...new Set(productIds.map((id) => id.trim()).filter(Boolean))];
  if (!ids.length) return { data: [], error: null };
  const { data, error } = await client
    .from("product_aliases")
    .select("id, alias_text, canonical_name, product_id")
    .in("product_id", ids)
    .order("created_at", { ascending: false });
  return { data: error ? [] : (data ?? []), error };
}
export async function queryProductAliasesForProducts(
  client: AliasClient,
  productIds: string[],
): Promise<Array<Record<string, unknown>>> {
  return (await queryProductAliasesForProductsResult(client, productIds)).data;
}
export async function queryProductAliasesForProduct(
  client: AliasClient,
  productId: string,
): Promise<Array<Record<string, unknown>>> {
  return (await queryProductAliasesForProducts(client, [productId])).filter(
    (row) => row.product_id === productId,
  );
}
export async function queryAliasesByPattern(
  client: AliasClient,
  pattern: string,
): Promise<{ data: Array<Record<string, unknown>> | null; error: { message: string } | null }> {
  const { data, error } = await client
    .from("product_aliases")
    .select("alias_text, canonical_name, product_id")
    .ilike("alias_text", pattern);
  return { data, error };
}
