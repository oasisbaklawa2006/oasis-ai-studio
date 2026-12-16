import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { fetchActiveSkuCodeRules, type SkuCodeRule } from "@/lib/skuCodeRules";
import { allowedSubcategoryCodes } from "@/lib/skuTaxonomyMap";
import { normalizeLabel, suggestCode } from "./classificationSimilarity";

export type TaxonomyOption = { v: string; label: string };

/** Merge successfully persisted local inserts into a fetched snapshot by rule identity. */
export function mergeSkuRules(
  fetched: readonly SkuCodeRule[],
  inserted: readonly SkuCodeRule[],
): SkuCodeRule[] {
  const byIdentity = new Map(fetched.map((row) => [`${row.code_type}:${row.code}`, row]));
  for (const row of inserted) {
    byIdentity.set(`${row.code_type}:${row.code}`, row);
  }
  return [...byIdentity.values()];
}

/** Distinct, case-normalised product types already used on products. */
function distinctProductTypes(rows: readonly { product_type: string | null }[]): string[] {
  const seen = new Map<string, string>();
  for (const r of rows) {
    const label = String(r.product_type ?? "")
      .trim()
      .replace(/\s+/g, " ");
    if (!label) continue;
    const key = normalizeLabel(label);
    if (!seen.has(key)) seen.set(key, label);
  }
  return [...seen.values()].sort((a, b) => a.localeCompare(b));
}

/**
 * Subcategories valid for one category: the static map for known categories plus any custom
 * subcategory created under it (its `description` is `category:<CODE>`). No category → none.
 */
export function scopeSubcategories(
  rules: readonly SkuCodeRule[],
  categoryCode: string | null | undefined,
  divisionCode?: string | null,
): TaxonomyOption[] {
  const cat = String(categoryCode ?? "")
    .trim()
    .toUpperCase();
  if (!cat) return [];
  const allowed = allowedSubcategoryCodes(cat, divisionCode);
  return rules
    .filter((r) => r.code_type === "subcategory")
    .filter((r) => {
      const linked = /^category:(.+)$/i.exec(String(r.description ?? ""))?.[1]?.toUpperCase();
      if (linked) return linked === cat;
      return allowed ? allowed.includes(r.code.toUpperCase()) : false;
    })
    .map((r) => ({ v: r.code, label: r.label }));
}

/**
 * Governed taxonomy for the Full Editor: SKU code rules (division/category/subcategory/packaging)
 * and existing product types. `createRule` writes to `sku_code_rules` (RLS: team members); the
 * caller falls back to a pending-review entry when it throws.
 */
export function useTaxonomy() {
  const [rules, setRules] = useState<SkuCodeRule[]>([]);
  const [rulesLoaded, setRulesLoaded] = useState(false);
  const [productTypes, setProductTypes] = useState<string[]>([]);
  const mountedRef = useRef(true);
  const insertedRulesRef = useRef<SkuCodeRule[]>([]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    void fetchActiveSkuCodeRules()
      .then(({ rules: rows }) => {
        if (cancelled) return;
        setRules(mergeSkuRules(rows, insertedRulesRef.current));
        setRulesLoaded(true);
      })
      .catch(() => {
        if (cancelled) return;
        setRules(mergeSkuRules([], insertedRulesRef.current));
        setRulesLoaded(true);
      });
    void supabase
      .from("products")
      .select("product_type")
      .not("product_type", "is", null)
      .limit(2000)
      .then(({ data }) => {
        if (!cancelled && data) setProductTypes(distinctProductTypes(data));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const optionsFor = useCallback(
    (codeType: string): TaxonomyOption[] =>
      rules.filter((r) => r.code_type === codeType).map((r) => ({ v: r.code, label: r.label })),
    [rules],
  );

  /**
   * Subcategories valid for one category: the static map for known categories plus any custom
   * subcategory created under it (its `description` is `category:<CODE>`). No category → none.
   */
  const subcategoriesFor = useCallback(
    (categoryCode: string | null | undefined, divisionCode?: string | null) =>
      scopeSubcategories(rules, categoryCode, divisionCode),
    [rules],
  );

  const createRule = useCallback(
    async (
      codeType: "category" | "subcategory" | "packaging",
      label: string,
      categoryCode?: string | null,
    ) => {
      const taken = rules.filter((r) => r.code_type === codeType).map((r) => r.code);
      const code = suggestCode(label, taken);
      const description =
        codeType === "subcategory" && categoryCode ? `category:${categoryCode}` : null;
      const { error } = await supabase.from("sku_code_rules").insert({
        code_type: codeType,
        code,
        label,
        is_active: true,
        sort_order: 900,
        description,
      });
      if (error) throw new Error(error.message);
      const row: SkuCodeRule = {
        code,
        label,
        code_type: codeType,
        sort_order: 900,
        is_active: true,
        description,
      };
      if (mountedRef.current) {
        insertedRulesRef.current = mergeSkuRules(insertedRulesRef.current, [row]);
        setRules((prev) => mergeSkuRules(prev, [row]));
      }
      return { v: code, label } satisfies TaxonomyOption;
    },
    [rules],
  );

  const productTypeOptions = useMemo(
    () => productTypes.map((t) => ({ v: t, label: t })),
    [productTypes],
  );

  return {
    rules,
    rulesLoaded,
    optionsFor,
    subcategoriesFor,
    createRule,
    productTypeOptions,
    setProductTypes,
  };
}
