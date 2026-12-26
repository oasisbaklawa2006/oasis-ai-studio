import { packagingAuthorityFromRulesResult } from "@/features/productAuthority/catalogueReadyGate";
import {
  fetchProductAuthorityBundle,
  fetchProductsForMasterList,
} from "@/features/productMaster/productListFetch";
import { supabase } from "@/integrations/supabase/client";
import { canWriteProductsDirectly } from "@/shared/auth/centralPermissions";
import { type BuyerChecklistItem, buildBuyerChecklist, indiaToday } from "./buyerChecklist";

export async function loadBuyerChecklist(): Promise<BuyerChecklistItem[]> {
  const [list, bundle] = await Promise.all([
    fetchProductsForMasterList({ showArchived: false }),
    fetchProductAuthorityBundle(),
  ]);
  if (list.error) throw new Error(list.error);
  // A half-loaded price or photo list would report things as missing that are not.
  if (bundle.hadErrors) throw new Error("Prices, photos or minimums could not be read.");
  return buildBuyerChecklist({
    products: list.products,
    pricingByProduct: bundle.pricingByProduct,
    moqByProduct: bundle.moqByProduct,
    mediaByProduct: bundle.mediaByProduct,
    packagingAuthority: packagingAuthorityFromRulesResult({ rules: bundle.rules, error: null }),
    today: indiaToday(),
  });
}

async function updateProducts(
  ids: string[],
  change: { is_catalogue_ready?: boolean; visible_in_catalog: boolean },
): Promise<number> {
  if (!(await canWriteProductsDirectly())) {
    throw new Error("Your login cannot change what buyers see. Ask an owner account to do it.");
  }
  // Row security drops refused rows silently, so only the rows that come back were changed.
  const { data, error } = await supabase.from("products").update(change).in("id", ids).select("id");
  if (error) throw new Error(error.message);
  return data.length;
}

/**
 * Switch products on for buyers. Everything is read again first, so a product that lost its price
 * or photo since the page opened is left out.
 */
export async function showToBuyers(ids: string[]): Promise<{ shown: number; skipped: number }> {
  const wanted = new Set(ids);
  const allowed = (await loadBuyerChecklist())
    .filter((item) => wanted.has(item.id) && (item.status === "ready" || item.status === "hidden"))
    .map((item) => item.id);
  const shown =
    allowed.length === 0
      ? 0
      : await updateProducts(allowed, { is_catalogue_ready: true, visible_in_catalog: true });
  return { shown, skipped: ids.length - shown };
}

export function hideFromBuyers(id: string): Promise<void> {
  return updateProducts([id], { visible_in_catalog: false }).then((changed) => {
    if (changed !== 1) throw new Error("The product was not changed.");
  });
}
