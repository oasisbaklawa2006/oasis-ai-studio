import { AlertTriangle, Copy, Lock, Unlock } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { HelpTip } from "@/components/HelpTip";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  deriveDivisionCode,
  missingSkuInputs,
  plainSkuError,
} from "@/features/productAuthority/skuSegments";
import { supabase } from "@/integrations/supabase/client";
import { fetchActiveSkuCodeRules } from "@/lib/skuCodeRules";
import { invalidSkuTaxonomyMessage } from "@/lib/skuTaxonomyMap";

interface Props {
  value: {
    sku?: string | null;
    sku_locked?: boolean;
    division_code?: string | null;
    category_code?: string | null;
    subcategory_code?: string | null;
    packaging_code?: string | null;
    legacy_sku?: string | null;
    product_class?: string | null;
  };
  canOverride: boolean;
  productClass?: string | null;
  /** Saved product id, so a collision check ignores the product's own SKU. */
  productId?: string | null;
  onChange: (patch: Record<string, unknown>) => void;
}

/**
 * Simplified SKU controls. Category, Subcategory and Packaging are chosen in the Identity fields;
 * the division is derived behind the scenes. Staff only see Generate SKU and Override SKU.
 */
export function SkuBuilder({ value, canOverride, productClass, productId, onChange }: Props) {
  const [divisions, setDivisions] = useState<string[]>([]);
  const [customLinks, setCustomLinks] = useState<Map<string, string>>(new Map());
  const [rulesLoaded, setRulesLoaded] = useState(false);
  const [rulesCount, setRulesCount] = useState(0);
  const [overriding, setOverriding] = useState(false);
  const [overrideSku, setOverrideSku] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  const effectiveProductClass = productClass ?? value.product_class ?? null;

  // A result that arrives after the operator opened a different product must never be applied to
  // it. The editor session is identified by the saved product id (null for a new product).
  const sessionRef = useRef<string | null>(productId ?? null);
  const overrideTokenRef = useRef(0);
  const choicesRef = useRef("");
  choicesRef.current = `${value.category_code}|${value.subcategory_code}|${value.packaging_code}`;
  useEffect(() => {
    sessionRef.current = productId ?? null;
    setOverriding(false);
    setOverrideSku("");
    setReason("");
  }, [productId]);

  // Re-read the rules when the classification changes so a subcategory created in this session is recognised.
  // biome-ignore lint/correctness/useExhaustiveDependencies: category/subcategory are intentional refetch triggers
  useEffect(() => {
    void fetchActiveSkuCodeRules().then(({ rules }) => {
      setDivisions(rules.filter((r) => r.code_type === "division").map((r) => r.code));
      // Custom subcategories are linked to their category through the rule description.
      setCustomLinks(
        new Map(
          rules.flatMap((r) => {
            const linked = /^category:(.+)$/i.exec(String(r.description ?? ""))?.[1];
            return r.code_type === "subcategory" && linked
              ? [[r.code.toUpperCase(), linked.toUpperCase()] as [string, string]]
              : [];
          }),
        ),
      );
      setRulesCount(rules.length);
      setRulesLoaded(true);
    });
  }, [value.category_code, value.subcategory_code]);

  const division = deriveDivisionCode(value.category_code, divisions, value.division_code);
  const missing = missingSkuInputs({
    division_code: division,
    category_code: value.category_code ?? null,
    subcategory_code: value.subcategory_code ?? null,
    packaging_code: value.packaging_code ?? null,
  });
  const linkedCategory = customLinks.get(String(value.subcategory_code ?? "").toUpperCase());
  const isLinkedCustomSubcategory =
    !!linkedCategory && linkedCategory === String(value.category_code ?? "").toUpperCase();
  // An approved custom subcategory linked to this category is valid even though the built-in
  // map does not list it.
  const taxonomyInvalid = isLinkedCustomSubcategory
    ? null
    : invalidSkuTaxonomyMessage({
        category_code: value.category_code,
        subcategory_code: value.subcategory_code,
        packaging_code: value.packaging_code,
        division_code: division,
        product_class: effectiveProductClass,
      });
  const rulesMissing = rulesLoaded && rulesCount === 0;
  const divisionMissing = missing.length === 0 && !division;
  const blockedReason = rulesMissing
    ? "The SKU code list is not available right now. An admin can still use Override SKU."
    : missing.length
      ? `Pick ${missing.join(", ")} above first.`
      : divisionMissing
        ? "This category has no division yet. Pick an existing category or ask an admin."
        : taxonomyInvalid;
  const canGenerate = !blockedReason;

  const generate = async () => {
    if (!canGenerate || !division) return;
    const startedFor = sessionRef.current;
    const startedChoices = `${value.category_code}|${value.subcategory_code}|${value.packaging_code}`;
    setBusy(true);
    try {
      const { data, error } = await supabase.rpc("generate_oasis_sku", {
        _division_code: division,
        _category_code: value.category_code as string,
        _subcategory_code: value.subcategory_code as string,
        _packaging_code: value.packaging_code as string,
      });
      if (sessionRef.current !== startedFor) return;
      if (choicesRef.current !== startedChoices) {
        return toast.info(
          "Your choices changed while the SKU was being created. Generate it again.",
        );
      }
      if (error) return toast.error(plainSkuError(error));
      onChange({
        sku: data,
        division_code: division,
        sku_locked: true,
        sku_generated_at: new Date().toISOString(),
        serial_no: data ? Number(String(data).slice(-4)) : null,
      });
      toast.success("SKU generated");
    } catch (e) {
      toast.error(plainSkuError(e));
    } finally {
      setBusy(false);
    }
  };

  const applyOverride = async () => {
    const next = overrideSku.trim();
    if (!next) return toast.error("Type the new SKU you want to use.");
    if (!reason.trim()) return toast.error("Add a reason so the change can be audited.");
    const startedFor = sessionRef.current;
    const token = ++overrideTokenRef.current;
    setBusy(true);
    try {
      // Collision check: another product must not already hold this SKU.
      const { data: clash, error } = await supabase
        .from("products")
        .select("id")
        .eq("sku", next)
        .limit(2);
      if (sessionRef.current !== startedFor || overrideTokenRef.current !== token) return;
      if (error) return toast.error(plainSkuError(error));
      if ((clash ?? []).some((r) => r.id !== productId)) {
        return toast.error("That SKU is already used by another product. Choose a different one.");
      }
      onChange({
        legacy_sku: value.legacy_sku ?? value.sku ?? null,
        sku: next,
        sku_locked: true,
        external_reference_code: reason.trim(),
      });
      setOverriding(false);
      setOverrideSku("");
      setReason("");
      toast.success("SKU overridden — remember to save.");
    } catch (e) {
      toast.error(plainSkuError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="card-elevated p-6 space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="font-display text-xl">SKU · System identity</h3>
        {value.sku_locked ? (
          <Lock className="h-4 w-4 text-muted-foreground" />
        ) : (
          <Unlock className="h-4 w-4 text-warning" />
        )}
      </div>

      <div className="rounded-lg bg-muted/50 p-3">
        <div className="text-xs text-muted-foreground uppercase tracking-wider mb-1">
          Current SKU
        </div>
        <div className="flex items-center gap-2">
          <code className="text-base font-mono flex-1 truncate">
            {value.sku ?? "Not generated yet"}
          </code>
          {value.sku && (
            <Button
              size="icon"
              variant="ghost"
              aria-label="Copy SKU"
              onClick={() => {
                void (async () => {
                  try {
                    await navigator.clipboard.writeText(value.sku ?? "");
                    toast.success("Copied");
                  } catch {
                    toast.error("Could not copy the SKU. Select it and copy manually.");
                  }
                })();
              }}
            >
              <Copy className="h-4 w-4" />
            </Button>
          )}
        </div>
        {value.legacy_sku && (
          <div className="text-[11px] text-muted-foreground mt-1">
            Legacy: <code>{value.legacy_sku}</code>
          </div>
        )}
      </div>

      {blockedReason && !value.sku_locked && (
        <p className="text-xs text-warning border border-warning/30 bg-warning/5 rounded-md px-2 py-1.5">
          {blockedReason}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Button
          onClick={() => {
            void generate();
          }}
          disabled={!canGenerate || busy}
          title={blockedReason ?? "Create the next SKU from Category, Subcategory and Packaging"}
        >
          Generate SKU
        </Button>
        <HelpTip
          label="Generate SKU"
          text="Creates the next unique SKU from the Category, Subcategory and Packaging you picked above. The division is filled in for you."
        />
        {canOverride && !overriding && (
          <>
            <Button
              variant="outline"
              onClick={() => {
                setOverriding(true);
              }}
            >
              Override SKU
            </Button>
            <HelpTip
              label="Override SKU"
              text="Replace the SKU with your own code. A reason is required and the old SKU is kept as the legacy reference. The code must not already be used by another product."
            />
          </>
        )}
      </div>

      {overriding && (
        <div className="border rounded-lg p-3 space-y-2 bg-warning/5">
          <div className="flex gap-2 text-warning text-xs items-start">
            <AlertTriangle className="h-4 w-4 flex-shrink-0 mt-0.5" />
            <span>
              SKU is used across catalogue, labels, barcode, inventory and future integrations.
              Changing it may break external references.
            </span>
          </div>
          <Input
            placeholder="New SKU"
            aria-label="New SKU"
            value={overrideSku}
            onChange={(e) => {
              setOverrideSku(e.target.value);
            }}
          />
          <Input
            placeholder="Reason for override"
            aria-label="Reason for override"
            value={reason}
            onChange={(e) => {
              setReason(e.target.value);
            }}
          />
          <div className="flex gap-2">
            <Button
              size="sm"
              disabled={busy}
              onClick={() => {
                void applyOverride();
              }}
            >
              Apply override
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                overrideTokenRef.current += 1;
                setOverriding(false);
              }}
            >
              Cancel
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
