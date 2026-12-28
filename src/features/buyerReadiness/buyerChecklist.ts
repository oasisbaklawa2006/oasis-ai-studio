/**
 * What each product still needs before buyers can see and order it.
 *
 * The facts that decide visibility and price mirror Core's `published_products_v1` and
 * `buyer_product_prices_v1`; everything else comes from the same catalogue-ready gate the product
 * editor uses, so this list can never offer a product that the editor would refuse.
 */
import {
  evaluateCatalogueReadyGate,
  type PackagingTaxonomyAuthority,
} from "@/features/productAuthority/catalogueReadyGate";
import { resolvePricing } from "@/features/productAuthority/pricingAuthority";
import { dbRowToProductForm } from "@/features/productAuthority/productSchemaAdapter";
import { saleTypeFromForm } from "@/features/productAuthority/saleType";
import {
  type MoqRuleRow,
  mapMoqRules,
  mapPricingRules,
  type PricingRuleRow,
} from "@/features/productTruth/channelAuthorityMappers";
import {
  buildProductReadinessSnapshot,
  type ProductAuthorityBundle,
} from "@/features/readiness/productReadinessSnapshot";

export type BuyerNeedKey = "photo" | "price" | "gst" | "other";
export type BuyerNeed = { key: BuyerNeedKey; label: string };

export type BuyerChecklistStatus =
  /** Buyers see it and can order it. */
  | "live"
  /** Buyers see it, but something stops them ordering it. */
  | "live_problem"
  /** Nothing is missing; it only has to be switched on. */
  | "ready"
  /** Finished earlier and then hidden on purpose. */
  | "hidden"
  /** Something is still missing. */
  | "missing";

export type BuyerChecklistItem = {
  id: string;
  name: string;
  sku: string;
  category: string;
  photoUrl: string | null;
  status: BuyerChecklistStatus;
  needs: BuyerNeed[];
};

type ProductRow = Record<string, unknown> & { id: string };
type PriceRow = PricingRuleRow & { gst_rate?: number | null; updated_at?: string | null };

export type BuyerChecklistInput = {
  products: ProductRow[];
  pricingByProduct: Record<string, PriceRow[]>;
  moqByProduct: Record<string, MoqRuleRow[]>;
  mediaByProduct: Record<string, NonNullable<ProductAuthorityBundle["productMediaRows"]>>;
  packagingAuthority: PackagingTaxonomyAuthority | null;
  /** Today's date in India, YYYY-MM-DD: Core compares price dates on the Indian calendar. */
  today: string;
};

const text = (value: unknown): string => (typeof value === "string" ? value.trim() : "");

/** Today's date on the Indian calendar, as Core uses for price validity. */
export function indiaToday(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(now);
}

/** Newest first; a missing date sorts last, as in Core. */
const newestFirst = (left: unknown, right: unknown): number => {
  const a = text(left);
  const b = text(right);
  if (a === b) return 0;
  if (!a) return 1;
  if (!b) return -1;
  return a < b ? 1 : -1;
};

const isB2b = (row: PriceRow) => text(row.price_channel).toLowerCase() === "b2b";

/** The one approved price rule Core shows to buyers, or null when there is none. */
export function buyerPriceRule(rows: PriceRow[], today: string): PriceRow | null {
  return (
    rows
      .filter(
        (row) =>
          isB2b(row) &&
          text(row.approval_status).toLowerCase() === "approved" &&
          Number(row.calculated_price ?? row.base_price ?? 0) > 0 &&
          (!row.valid_from || row.valid_from <= today) &&
          (!row.valid_until || row.valid_until >= today),
      )
      .sort(
        (a, b) =>
          newestFirst(a.valid_from, b.valid_from) ||
          newestFirst(a.approved_at, b.approved_at) ||
          newestFirst(a.updated_at, b.updated_at) ||
          newestFirst(a.id, b.id),
      )[0] ?? null
  );
}

/** Gate wording → words the owner uses. Unlisted reasons are shown as the gate gives them. */
const GATE_WORDS: Array<[RegExp, string]> = [
  [/^MRP missing$/, "Retail price (MRP)"],
  [/^Export price missing$/, "Export price"],
  [/^Packaging missing$/, "Pack type that matches the product code"],
  [/^SKU invalid/, "A proper product code"],
  [/^Channel MOQ missing for (b2b|retail)$/, "Minimum order"],
  [/^(MOQ |Structured MOQ)/, "Minimum order"],
  [/^B2B price needs review/, "One price: two approved buyer prices disagree"],
  [/^MRP needs review/, "One MRP: two values disagree"],
  [/^Export price needs review/, "One export price: two approved values disagree"],
];

/** The product details behind a "Product Truth" score that is too low, by dimension. */
const DETAIL_WORDS: Partial<Record<string, string>> = {
  content_status: "Product name",
  uom_status: "Selling unit (kg, box or piece)",
  packaging_status: "Pieces per kg or pack contents",
  compliance_status: "HSN and GST check",
  production_mapping_status: "Factory department",
};

/** Shown through their own needs, so the gate's version would repeat them. */
const COVERED_BY_OWN_NEED = new Set(["B2B price missing", "Hero image missing"]);

const plainReason = (reason: string): string =>
  GATE_WORDS.find(([pattern]) => pattern.test(reason))?.[1] ?? reason;

function gateNeeds(input: BuyerChecklistInput, product: ProductRow): BuyerNeed[] {
  const pricingRows = input.pricingByProduct[product.id] ?? [];
  const moqRows = input.moqByProduct[product.id] ?? [];
  const form = dbRowToProductForm(product, {});
  const prices = mapPricingRules(pricingRows);
  const snapshot = buildProductReadinessSnapshot(product, {
    productMediaRows: input.mediaByProduct[product.id] ?? [],
    pricingRows,
    moqRows,
  });
  const leadTime = Number(form.lead_time_days);
  const gate = evaluateCatalogueReadyGate({
    sku: text(form.sku),
    saleType: saleTypeFromForm(form),
    pricing: resolvePricing(form, prices),
    packagingCode: text(form.packaging_code),
    packagingAuthority: input.packagingAuthority,
    heroImageUrl: snapshot.derivedHeroUrl ?? text(form.hero_image_url),
    truthScore: snapshot.readiness.score,
    truthMaxScore: snapshot.readiness.maxScore,
    moq: form,
    channelMoqRules: mapMoqRules(moqRows),
    pricedChannels: prices
      .filter((price) => price.sellingPrice != null || price.mrp != null)
      .map((price) => price.channel),
    productLeadTimeDays: Number.isFinite(leadTime) && leadTime > 0 ? leadTime : null,
  });
  const labels = gate.blockers
    .filter((reason) => !COVERED_BY_OWN_NEED.has(reason))
    .flatMap((reason) => {
      if (!reason.startsWith("Product Truth ")) return [plainReason(reason)];
      return snapshot.readiness.dimensions
        .filter((entry) => !entry.complete)
        .map((entry) => DETAIL_WORDS[entry.dimension])
        .filter((label): label is string => Boolean(label));
    });
  return [...new Set(labels)].map((label) => ({ key: "other" as const, label }));
}

export function buildBuyerChecklist(input: BuyerChecklistInput): BuyerChecklistItem[] {
  const items: BuyerChecklistItem[] = [];
  for (const product of input.products) {
    if (product.is_active !== true || product.usage_scope !== "sellable") continue;

    const priceRows = input.pricingByProduct[product.id] ?? [];
    const rule = buyerPriceRule(priceRows, input.today);
    const photoUrl = text(product.hero_image_url) || text(product.image_url) || null;
    const needs: BuyerNeed[] = [];
    if (!photoUrl) needs.push({ key: "photo", label: "Photo" });
    if (!rule) {
      const waiting = priceRows.some(
        (row) => isB2b(row) && /pending|needs_review/.test(text(row.approval_status).toLowerCase()),
      );
      needs.push({
        key: "price",
        label: waiting ? "Buyer price is waiting for approval" : "Approved buyer price",
      });
    } else if (rule.gst_rate == null) {
      needs.push({ key: "gst", label: "GST rate on the buyer price" });
    }

    const shown =
      product.is_catalogue_ready === true &&
      product.visible_in_catalog === true &&
      text(product.sku) !== "";
    let status: BuyerChecklistStatus;
    if (shown) {
      status = needs.length > 0 ? "live_problem" : "live";
    } else {
      needs.push(...gateNeeds(input, product));
      if (needs.length > 0) status = "missing";
      else status = product.is_catalogue_ready === true ? "hidden" : "ready";
    }

    items.push({
      id: product.id,
      name: text(product.product_name) || text(product.name) || "Unnamed product",
      sku: text(product.sku),
      category: text(product.category),
      photoUrl,
      status,
      needs,
    });
  }
  return items.sort((a, b) => a.name.localeCompare(b.name));
}
