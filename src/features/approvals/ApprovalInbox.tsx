import type { SupabaseClient } from "@supabase/supabase-js";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { PageHeader } from "@/components/PageHeader";
import { PrivateMediaPreview } from "@/components/PrivateMediaPreview";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  isMediaDraftApprovalUiBlocked,
  MEDIA_CATALOGUE_APPROVAL_BLOCKED_MESSAGE,
} from "@/features/mediaWorkspace/mediaCatalogueApprovalPolicy";
import {
  isMediaPromotionEnabled,
  isStagedPromotionCandidate,
  promoteMediaSubmission,
} from "@/features/mediaWorkspace/mediaPromotion";
import { fetchSubmissionProductNames } from "@/features/mediaWorkspace/mediaReviewDesk";
import { evaluateMobileApprovalAction } from "@/features/mobileApproval/mobileApprovalAuthority";
import {
  blockPilotApprovalMessage,
  isDraftSku,
  isStructuredOasisSku,
} from "@/features/productAuthority/skuGuard";
import { useCatalogueReviewer } from "@/hooks/useCatalogueReviewer";
import { supabase } from "@/integrations/supabase/client";
import type { ExtendedDatabase } from "@/integrations/supabase/types.extensions";
import {
  filterApprovalItemsByDraftId,
  productBuilderDraftReceiptPath,
} from "./draftReceiptNavigation";
import { formatPricing } from "./formatPricing";
import { validateReviewResult } from "./reviewResult";

type ReviewDatabase = Omit<ExtendedDatabase, "public"> & {
  public: Omit<ExtendedDatabase["public"], "Functions"> & {
    Functions: ExtendedDatabase["public"]["Functions"] &
      Record<
        (typeof SOURCES)[number]["approve"],
        { Args: { draft_id: string }; Returns: unknown }
      > &
      Record<
        (typeof SOURCES)[number]["reject"],
        { Args: { draft_id: string; reason: string }; Returns: unknown }
      >;
  };
};
const draftDb = supabase as unknown as SupabaseClient<ReviewDatabase>;

type ApprovalStatus = "pending_approval" | "approved" | "rejected";

type ApprovalItem = {
  id: string;
  status: ApprovalStatus;
  payload?: Record<string, unknown> | null;
  operation?: string | null;
  submitted_at?: string | null;
  submitted_by?: string | null;
  submitter_name?: string | null;
  submitter_email?: string | null;
  rejected_at?: string | null;
  rejection_reason?: string | null;
  reviewed_at?: string | null;
  target_record_id?: string | null;
  draftType: string;
  approveFn: string | null;
  rejectFn: string | null;
  governedByCentral: boolean;
};

// Pricing and MOQ are Central/Core-governed commercial authority (Point 27,
// Finding 2) - approval for those draft types happens in Central, not here.
// AI Studio's editorial reviewers still see pricing/moq drafts (read-only,
// via the "awaiting Central approval" note below) but cannot action them.
const SOURCES = [
  {
    type: "product",
    table: "catalogue_product_drafts",
    approve: "approve_catalogue_product_draft",
    reject: "reject_catalogue_product_draft",
  },
  {
    type: "media",
    table: "catalogue_media_submissions",
    approve: "approve_catalogue_media_submission",
    reject: "reject_catalogue_media_submission",
  },
  {
    type: "alias",
    table: "catalogue_alias_drafts",
    approve: "approve_catalogue_alias_draft",
    reject: "reject_catalogue_alias_draft",
  },
  {
    type: "bom",
    table: "catalogue_bom_drafts",
    approve: "approve_catalogue_bom_draft",
    reject: "reject_catalogue_bom_draft",
  },
  {
    type: "tag",
    table: "catalogue_tag_drafts",
    approve: "approve_catalogue_tag_draft",
    reject: "reject_catalogue_tag_draft",
  },
] as const;

const CENTRAL_GOVERNED_SOURCES = [
  { type: "moq", table: "catalogue_moq_drafts" },
  { type: "pricing", table: "catalogue_pricing_drafts" },
] as const;

const OPERATION_LABELS: Record<string, string> = {
  create: "New",
  update: "Change",
  delete_request: "Remove",
};

const TABS = [
  { key: "pending_approval", label: "Waiting" },
  { key: "approved", label: "Approved" },
  { key: "rejected", label: "Rejected" },
] as const;

/** Fallback labels when payload has no `needs_admin_review_flags` (main inbox behavior). */
const FLAG_CHIPS = ["SKU", "Pricing", "Nutrition", "Compliance", "BOM", "MOQ", "Department"];

const getSubmittedBy = (item: ApprovalItem) => item.submitter_name || item.submitter_email || null;

const formatAge = (dateStr?: string | null) => {
  if (!dateStr) return "Submitted recently";
  const ms = Date.now() - new Date(dateStr).getTime();
  const minutes = Math.max(1, Math.floor(ms / 60000));
  if (minutes < 60) return `Submitted ${minutes} minute${minutes === 1 ? "" : "s"} ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `Submitted ${hours} hour${hours === 1 ? "" : "s"} ago`;
  const days = Math.floor(hours / 24);
  return `Submitted ${days} day${days === 1 ? "" : "s"} ago`;
};

const submittedTime = (item: ApprovalItem) => Date.parse(item.submitted_at ?? "") || 0;

/** Each draft table loads separately, so without this a new request sits below older types. */
const newestSubmittedFirst = (a: ApprovalItem, b: ApprovalItem) =>
  submittedTime(b) - submittedTime(a);

const NESTED_PATH_SEGMENT = /^[a-zA-Z_][a-zA-Z0-9_]*$/;

const nestedRead = (payload: Record<string, unknown> | null | undefined, path: string) => {
  if (!payload) return undefined;
  let current: unknown = payload;
  for (const key of path.split(".")) {
    if (!NESTED_PATH_SEGMENT.test(key)) return undefined;
    if (!current || typeof current !== "object") return undefined;
    const record = current as Record<string, unknown>;
    if (!Object.hasOwn(record, key)) return undefined;
    current = Reflect.get(record, key);
  }
  return current;
};

const read = (payload: Record<string, unknown> | null | undefined, ...paths: string[]) => {
  for (const path of paths) {
    const value = nestedRead(payload, path);
    if (value !== undefined && value !== null && value !== "") return String(value);
  }
  return "—";
};

const formatProductMoq = (payload: Record<string, unknown> | null | undefined) => {
  const moqValue = nestedRead(payload, "moq.moq_value");
  const moqUom = nestedRead(payload, "moq.moq_uom");
  const incValue = nestedRead(payload, "moq.increment_value");
  const incUom = nestedRead(payload, "moq.increment_uom");

  const base = [moqValue, moqUom]
    .filter((v) => v !== undefined && v !== null && v !== "")
    .join(" ");
  const increment = [incValue, incUom]
    .filter((v) => v !== undefined && v !== null && v !== "")
    .join(" ");

  if (!base && !increment) {
    const legacy = nestedRead(payload, "moq");
    return typeof legacy === "string" || typeof legacy === "number" ? String(legacy) || "—" : "—";
  }
  if (!increment) return base;
  return `${base}, increment ${increment}`;
};

const formatBom = (payload: Record<string, unknown> | null | undefined) => {
  const required = nestedRead(payload, "bom.required");
  const expectedType = nestedRead(payload, "bom.expected_type");
  const requiredText = required === true ? "Required" : required === false ? "Not required" : null;
  const expectedTypeLabel =
    typeof expectedType === "string"
      ? expectedType
      : typeof expectedType === "number" || typeof expectedType === "boolean"
        ? String(expectedType)
        : null;
  if (requiredText && expectedTypeLabel) return `${requiredText} (${expectedTypeLabel})`;
  if (requiredText) return requiredText;
  if (expectedType) return String(expectedType);

  const legacyRequired = read(payload, "bom_required");
  const legacyType = read(payload, "expected_bom_type");
  if (legacyRequired !== "—" || legacyType !== "—") {
    return [legacyRequired !== "—" ? legacyRequired : null, legacyType !== "—" ? legacyType : null]
      .filter(Boolean)
      .join(" · ");
  }
  return "—";
};

const getReviewFlags = (payload: Record<string, unknown> | null | undefined) => {
  const flags = nestedRead(payload, "needs_admin_review_flags");
  if (!flags || typeof flags !== "object") return [];
  return Object.entries(flags)
    .filter(([, enabled]) => enabled === true)
    .map(([key]) => key.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()));
};

const getDisplayReviewFlags = (payload: Record<string, unknown> | null | undefined) => {
  const dynamic = getReviewFlags(payload);
  return dynamic.length > 0 ? dynamic : FLAG_CHIPS;
};

/** What the draft says about the product, without the fields it leaves empty. */
const productFacts = (payload: ApprovalItem["payload"]) =>
  [
    ["Product name", read(payload, "identity.product_name", "product_name", "name")],
    ["Class", read(payload, "identity.product_class", "product_class", "class")],
    ["Type", read(payload, "identity.product_type", "product_type", "type")],
    ["Category", read(payload, "identity.category", "category")],
    ["Subcategory", read(payload, "identity.subcategory", "subcategory")],
    ["Store", read(payload, "identity.main_department", "main_department")],
    ["Made by", read(payload, "identity.production_department", "production_department")],
    ["Pack", read(payload, "packing.pack_preview", "packing.pack_size", "primary_pack")],
    ["Minimum order", formatProductMoq(payload)],
    ["Price", formatPricing(payload)],
    ["Compliance check", read(payload, "compliance.review_needed", "compliance_review_needed")],
    ["Material list", formatBom(payload)],
  ].filter(([, value]) => value !== "—");

const TYPE_WORDS: Record<string, string> = {
  moq: "minimum order",
  pricing: "price",
  media: "photo",
  bom: "material list",
};

const CHANNEL_WORDS: Record<string, string> = {
  b2b: "Business buyers",
  retail: "Retail",
  export: "Export",
  mrp: "MRP",
};

/** Price, minimum and photo drafts: which product, and what would change. */
const draftFacts = (item: ApprovalItem, names: ReadonlyMap<string, string>) => {
  const { payload } = item;
  const productId = read(payload, "product_id");
  const unit = (key: string) => {
    const value = read(payload, key);
    return value === "—" ? "" : ` ${value}`;
  };
  const amount = read(payload, "calculated_price", "base_price");
  const minimum = read(payload, "moq_value");
  const gst = read(payload, "gst_rate");
  const channel = read(payload, "price_channel", "channel");
  return [
    ["Product", names.get(productId) ?? read(payload, "product_name", "product_id")],
    ["For", CHANNEL_WORDS[channel.toLowerCase()] ?? channel],
    ["Price", amount === "—" ? "—" : `₹${amount}${unit("uom").replace(" ", " per ")}`],
    ["GST", item.draftType !== "pricing" ? "—" : gst === "—" ? "Not set" : `${gst}%`],
    ["Minimum order", minimum === "—" ? "—" : `${minimum}${unit("moq_uom")}`],
  ].filter(([, value]) => value !== "—");
};

/** Why a product draft cannot be approved because of its SKU; null when it can. */
const productSkuBlock = (payload: ApprovalItem["payload"]): string | null => {
  const sku = read(payload, "sku_draft.sku", "identity.sku", "sku");
  // `read` answers "—" for nothing. Core issues the SKU of a new product from the draft's codes.
  if (sku === "—") return null;
  if (isDraftSku(sku)) return blockPilotApprovalMessage(sku) ?? "A DRAFT- SKU cannot be approved.";
  return isStructuredOasisSku(sku)
    ? null
    : `SKU ${sku} is not in the Oasis format (OAS-…). Correct it before approving.`;
};

const isUploadedProduct = (item: ApprovalItem) =>
  item.status === "pending_approval" &&
  item.draftType === "product" &&
  (item.operation === "create" || item.operation === "update") &&
  nestedRead(item.payload, "category1_import") === true &&
  productSkuBlock(item.payload) === null;

export default function ApprovalInbox() {
  const { isReviewer, loading: reviewerLoading } = useCatalogueReviewer();
  const [searchParams] = useSearchParams();
  const draftIdFilter = searchParams.get("draftId");
  const [items, setItems] = useState<ApprovalItem[]>([]);
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [activeTab, setActiveTab] = useState<ApprovalStatus>("pending_approval");

  const actionLocks = useRef(new Set<string>());
  const loadSequence = useRef(0);
  const [productNames, setProductNames] = useState<ReadonlyMap<string, string>>(() => new Map());
  const [loading, setLoading] = useState(true);
  const [inFlight, setInFlight] = useState<Set<string>>(() => new Set());
  const [loadError, setLoadError] = useState<string | null>(null);
  const [bulk, setBulk] = useState<{ done: number; total: number } | null>(null);
  const [bulkConfirm, setBulkConfirm] = useState(false);
  const [bulkFailures, setBulkFailures] = useState<string[]>([]);
  const fetchDraftRows = async (
    table: (typeof SOURCES)[number]["table"] | (typeof CENTRAL_GOVERNED_SOURCES)[number]["table"],
  ): Promise<Record<string, unknown>[]> => {
    const { data, error } = await draftDb
      .from(table)
      .select("*")
      .in("status", ["pending_approval", "approved", "rejected"])
      .order("submitted_at", { ascending: false });
    if (error) {
      throw new Error(`Failed to load ${table}: ${error.message}`);
    }
    return data ?? [];
  };

  const load = async () => {
    const sequence = ++loadSequence.current;
    setLoading(true);
    setItems([]);
    try {
      const all: ApprovalItem[] = [];
      const [standardRows, centralRows] = await Promise.all([
        Promise.all(SOURCES.map((s) => fetchDraftRows(s.table).then((rows) => ({ s, rows })))),
        Promise.all(
          CENTRAL_GOVERNED_SOURCES.map((s) =>
            fetchDraftRows(s.table).then((rows) => ({ s, rows })),
          ),
        ),
      ]);
      for (const { s, rows } of standardRows) {
        rows.forEach((d) => {
          all.push({
            ...d,
            draftType: s.type,
            approveFn: s.approve,
            rejectFn: s.reject,
            governedByCentral: false,
          } as ApprovalItem);
        });
      }
      for (const { s, rows } of centralRows) {
        rows.forEach((d) => {
          all.push({
            ...d,
            draftType: s.type,
            approveFn: null,
            rejectFn: null,
            governedByCentral: true,
          } as ApprovalItem);
        });
      }
      if (sequence !== loadSequence.current) return;
      setItems(all.sort(newestSubmittedFirst));
      setLoadError(null);
      const names = await fetchSubmissionProductNames(all).catch(() => new Map<string, string>());
      if (sequence === loadSequence.current) setProductNames(names);
    } catch {
      if (sequence !== loadSequence.current) return;
      setItems([]);
      setLoadError("Could not refresh approval inbox. Retry before reviewing drafts.");
    } finally {
      if (sequence === loadSequence.current) setLoading(false);
    }
  };

  // biome-ignore lint/correctness/useExhaustiveDependencies: run once when reviewer resolves; load() identity is stable in intent
  useEffect(() => {
    if (isReviewer) void load();
    else setItems([]);
    return () => {
      loadSequence.current += 1;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isReviewer]);

  const filteredItems = useMemo(
    () => filterApprovalItemsByDraftId(items, draftIdFilter),
    [draftIdFilter, items],
  );

  const groupedByStatus = useMemo(() => {
    return {
      pending_approval: filteredItems.filter((i) => i.status === "pending_approval"),
      approved: filteredItems.filter((i) => i.status === "approved"),
      rejected: filteredItems.filter((i) => i.status === "rejected"),
    };
  }, [filteredItems]);

  useEffect(() => {
    if (!draftIdFilter || filteredItems.length === 0) return;
    const match = filteredItems.find((i) => i.id === draftIdFilter.trim());
    if (match) setActiveTab(match.status);
  }, [draftIdFilter, filteredItems]);

  const uploaded = groupedByStatus.pending_approval.filter(isUploadedProduct);

  /** Approves uploaded products one after another; a refused one stays in the list with its reason. */
  const approveUploaded = async () => {
    if (!uploaded.length || bulk || loading || loadError || actionLocks.current.size) return;
    const failures: string[] = [];
    try {
      for (const [index, item] of uploaded.entries()) {
        setBulk({ done: index, total: uploaded.length });
        const name = read(item.payload, "identity.product_name");
        try {
          const { data, error } = await draftDb.rpc("approve_catalogue_product_draft", {
            draft_id: item.id,
          });
          const outcome = error
            ? { ok: false as const, message: error.message }
            : validateReviewResult(data, {
                action: "approved",
                draftId: item.id,
                draftTable: "catalogue_product_drafts",
              });
          if (!outcome.ok) failures.push(`${name}: ${outcome.message}`);
        } catch {
          failures.push(`${name}: no answer from the server, so check it before approving again`);
        }
      }
    } finally {
      setBulk(null);
      setBulkConfirm(false);
      setBulkFailures(failures);
      const approved = uploaded.length - failures.length;
      if (approved)
        toast.success(`${approved} ${approved === 1 ? "product" : "products"} approved`);
      await load();
    }
  };

  const approve = async (r: ApprovalItem) => {
    const gate = evaluateMobileApprovalAction("approve_contributor_draft", {
      isCatalogueReviewer: isReviewer,
      governedByCentral: r.governedByCentral,
    });
    if (!gate.allowed) {
      toast.error(gate.blockReason ?? "Approval blocked.");
      return;
    }
    if (r.governedByCentral || !r.approveFn) {
      toast.error("Prices and minimum quantities are approved in Oasis Central.");
      return;
    }
    if (isMediaDraftApprovalUiBlocked(r.draftType, r.payload)) {
      toast.warning(MEDIA_CATALOGUE_APPROVAL_BLOCKED_MESSAGE);
      return;
    }
    if (r.draftType === "product") {
      const blocked = productSkuBlock(r.payload);
      if (blocked) {
        toast.error(blocked);
        return;
      }
    }

    const key = `${r.draftType}:${r.id}`;
    if (loading || loadError || actionLocks.current.has(key)) return;
    actionLocks.current.add(key);
    setInFlight(new Set(actionLocks.current));
    try {
      if (
        r.draftType === "media" &&
        isMediaPromotionEnabled() &&
        isStagedPromotionCandidate(r.payload)
      ) {
        const promoted = await promoteMediaSubmission(r.id);
        if (promoted.ok) toast.success("Approved");
        else toast.error(promoted.message);
        await load();
        return;
      }
      const { data, error } = await draftDb.rpc(
        r.approveFn as (typeof SOURCES)[number]["approve"],
        { draft_id: r.id },
      );
      if (error) {
        if (/not finalized/i.test(error.message)) toast.warning(error.message);
        else toast.error(error.message);
        return;
      }
      const outcome = validateReviewResult(data, {
        action: "approved",
        draftId: r.id,
        draftTable: SOURCES.find((s) => s.type === r.draftType)?.table ?? "",
      });
      if (!outcome.ok) {
        toast.error(outcome.message);
        await load();
        return;
      }
      toast.success("Approved");
      await load();
    } catch {
      toast.error("Approval could not be confirmed. Refresh before retrying.");
      await load();
    } finally {
      actionLocks.current.delete(key);
      setInFlight(new Set(actionLocks.current));
    }
  };

  const reject = async (r: ApprovalItem) => {
    const gate = evaluateMobileApprovalAction("reject_contributor_draft", {
      isCatalogueReviewer: isReviewer,
      governedByCentral: r.governedByCentral,
    });
    if (!gate.allowed) {
      toast.error(gate.blockReason ?? "Rejection blocked.");
      return;
    }
    if (r.governedByCentral || !r.rejectFn) {
      toast.error("Prices and minimum quantities are approved in Oasis Central.");
      return;
    }
    const reason = (reasons[r.id] || "").trim();
    if (!reason) {
      toast.error("Rejection reason is required");
      return;
    }
    const key = `${r.draftType}:${r.id}`;
    if (loading || loadError || actionLocks.current.has(key)) return;
    actionLocks.current.add(key);
    setInFlight(new Set(actionLocks.current));
    try {
      const { data, error } = await draftDb.rpc(r.rejectFn as (typeof SOURCES)[number]["reject"], {
        draft_id: r.id,
        reason,
      });
      if (error) return toast.error(error.message);
      const outcome = validateReviewResult(data, {
        action: "rejected",
        draftId: r.id,
        draftTable: SOURCES.find((s) => s.type === r.draftType)?.table ?? "",
      });
      if (!outcome.ok) {
        toast.error(outcome.message);
        await load();
        return;
      }
      toast.success("Rejected");
      setReasons((x) => ({ ...x, [r.id]: "" }));
      await load();
    } catch {
      toast.error("Rejection could not be confirmed. Refresh before retrying.");
      await load();
    } finally {
      actionLocks.current.delete(key);
      setInFlight(new Set(actionLocks.current));
    }
  };

  if (reviewerLoading) {
    return (
      <div className="min-h-[40vh] flex items-center justify-center text-muted-foreground">
        Loading approval inbox…
      </div>
    );
  }

  const currentItems = groupedByStatus[activeTab];

  return (
    <>
      <PageHeader
        title="Approval Inbox"
        subtitle="Check new and changed products, photos and names, then approve or reject them."
      />

      <div className="space-y-4">
        {draftIdFilter ? (
          <div className="rounded-xl border border-border/60 bg-secondary/20 px-4 py-3 text-sm text-muted-foreground">
            Showing drafts matching draft id{" "}
            <span className="font-mono text-foreground">{draftIdFilter}</span>
            {filteredItems.length === 0 && !loading ? (
              <span>
                {" "}
                is not here. It may have been withdrawn, or your account may not be allowed to
                review it.
              </span>
            ) : null}
          </div>
        ) : null}
        {loading && <div role="status">Loading drafts…</div>}
        {loadError && (
          <div role="alert">
            {loadError}
            <Button onClick={() => void load()}>Retry</Button>
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          {TABS.map((tab) => {
            const count = groupedByStatus[tab.key].length;
            const isActive = activeTab === tab.key;
            return (
              <Button
                key={tab.key}
                variant={isActive ? "default" : "outline"}
                className="rounded-full"
                onClick={() => setActiveTab(tab.key)}
              >
                {tab.label}
                {loading || loadError ? "" : ` (${count})`}
              </Button>
            );
          })}
        </div>

        {activeTab === "pending_approval" && uploaded.length > 1 && (
          <div className="rounded-xl border border-border bg-secondary/20 p-4 space-y-3 text-sm">
            <p>
              <span className="font-medium text-foreground">
                {uploaded.length} products from the menu upload are waiting.
              </span>{" "}
              A new one gets a SKU, and buyers do not see it until it has a photo, an approved price
              and is published. A change updates the product you already have, including what buyers
              see of it.
            </p>
            {bulk ? (
              <p role="status">
                Approving {bulk.done + 1} of {bulk.total}. Keep this page open.
              </p>
            ) : bulkConfirm ? (
              <div className="flex flex-wrap items-center gap-2">
                <span>Approve all {uploaded.length} now?</span>
                <Button className="rounded-full" onClick={() => void approveUploaded()}>
                  Yes, approve {uploaded.length}
                </Button>
                <Button
                  variant="outline"
                  className="rounded-full"
                  onClick={() => {
                    setBulkConfirm(false);
                  }}
                >
                  Not now
                </Button>
              </div>
            ) : (
              <Button
                className="rounded-full"
                onClick={() => {
                  setBulkConfirm(true);
                }}
              >
                Approve all {uploaded.length}
              </Button>
            )}
          </div>
        )}
        {bulkFailures.length > 0 && (
          <div role="alert" className="rounded-xl border border-destructive/30 p-4 text-sm">
            <p className="font-medium">{bulkFailures.length} not approved:</p>
            <ul className="list-disc pl-5">
              {bulkFailures.map((failure) => (
                <li key={failure}>{failure}</li>
              ))}
            </ul>
          </div>
        )}

        <div className="space-y-4">
          {currentItems.length === 0 && !loading && !loadError && (
            <div className="catalogue-empty py-10">
              <p className="catalogue-empty-text">No items in this section.</p>
            </div>
          )}

          {currentItems.map((r) => {
            const isPending = r.status === "pending_approval";
            const isApproved = r.status === "approved";
            const isRejected = r.status === "rejected";
            const reviewFlags = getDisplayReviewFlags(r.payload);
            const flagsFromPayload = getReviewFlags(r.payload).length > 0;
            const mediaApprovalBlocked = isMediaDraftApprovalUiBlocked(r.draftType, r.payload);

            return (
              <div key={`${r.draftType}-${r.id}`} className="luxe-panel space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-sm">
                    <div className="font-semibold capitalize text-foreground">
                      {OPERATION_LABELS[r.operation ?? ""] ?? "Change"}:{" "}
                      {TYPE_WORDS[r.draftType] ?? r.draftType}
                    </div>
                  </div>

                  {isPending && (
                    <span className="badge-soft catalogue-status-review">Awaiting approval</span>
                  )}
                  {isApproved && (
                    <span className="badge-soft catalogue-status-published">Approved</span>
                  )}
                  {isRejected && (
                    <span className="badge-soft bg-destructive/10 text-destructive border border-destructive/20">
                      Rejected
                    </span>
                  )}
                </div>

                <div className="text-sm text-muted-foreground space-y-1">
                  <div>{formatAge(r.submitted_at)}</div>
                  {getSubmittedBy(r) && <div>Submitted by: {getSubmittedBy(r)}</div>}
                  {isRejected && (
                    <div className="text-destructive font-medium">
                      Reason: {r.rejection_reason || "No reason provided"}
                    </div>
                  )}
                  {isRejected && r.rejected_at && (
                    <div>Rejected at: {new Date(r.rejected_at).toLocaleString()}</div>
                  )}
                </div>

                {r.draftType === "product" ? (
                  <div className="rounded-xl border border-border/60 bg-secondary/30 p-4 text-sm space-y-2">
                    {productFacts(r.payload).map(([label, value]) => (
                      <div key={label}>
                        <span className="font-medium text-foreground">{label}:</span> {value}
                      </div>
                    ))}
                    <div className="pt-1">
                      <Link
                        className="text-accent-text underline underline-offset-2"
                        to={productBuilderDraftReceiptPath(r.id, r.target_record_id)}
                      >
                        Open in the product editor
                      </Link>
                    </div>

                    <div className="pt-2 border-t border-border/50">
                      <div className="font-medium mb-1.5 text-foreground">
                        Review Flags{flagsFromPayload ? "" : " (standard areas)"}:
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {reviewFlags.map((flag) => (
                          <span
                            key={flag}
                            className={`rounded-full px-2.5 py-0.5 text-xs ${flagsFromPayload ? "bg-accent/15 text-accent-foreground border border-accent/25" : "bg-muted text-muted-foreground"}`}
                          >
                            {flag}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                ) : r.draftType === "alias" ? (
                  <div className="rounded-xl border border-border/60 bg-secondary/30 p-4 text-sm space-y-2">
                    <div>
                      <span className="font-medium text-foreground">Alias:</span>{" "}
                      {read(r.payload, "alias_text", "alias")}
                    </div>
                    <div>
                      <span className="font-medium text-foreground">Product Name:</span>{" "}
                      {read(r.payload, "canonical_name", "product_name")}
                    </div>
                  </div>
                ) : (
                  <div className="rounded-xl border border-border/60 bg-secondary/30 p-4 text-sm space-y-2">
                    {draftFacts(r, productNames).map(([label, value]) => (
                      <div key={label}>
                        <span className="font-medium text-foreground">{label}:</span> {value}
                      </div>
                    ))}
                  </div>
                )}

                <details className="text-sm group">
                  <summary className="cursor-pointer text-muted-foreground hover:text-foreground transition-colors">
                    Technical details
                  </summary>
                  <p className="mt-2 text-xs text-muted-foreground">
                    Draft {r.id}, for {r.target_record_id || "a new record"}
                  </p>
                  <pre className="mt-2 text-xs bg-muted/50 border border-border/60 p-3 rounded-lg overflow-auto max-h-56">
                    {JSON.stringify(r.payload, null, 2)}
                  </pre>
                </details>

                {isPending &&
                  r.draftType === "media" &&
                  r.payload &&
                  isStagedPromotionCandidate(r.payload) && (
                    <PrivateMediaPreview draftId={r.id} payload={r.payload} />
                  )}

                {isPending && mediaApprovalBlocked && (
                  <div className="rounded-md border border-dashed bg-muted/20 px-3 py-2 text-xs text-muted-foreground">
                    {MEDIA_CATALOGUE_APPROVAL_BLOCKED_MESSAGE}
                  </div>
                )}

                {isPending && r.governedByCentral && (
                  <div className="rounded-md border border-dashed bg-muted/20 px-3 py-2 text-xs text-muted-foreground">
                    Prices and minimum quantities are approved in Oasis Central, under Catalogue
                    approvals.
                  </div>
                )}

                {isPending && !r.governedByCentral && (
                  <div className="flex flex-col sm:flex-row gap-2 pt-1">
                    <Input
                      className="flex-1"
                      placeholder="Rejection reason (required)"
                      value={reasons[r.id] ?? ""}
                      onChange={(e) => setReasons((x) => ({ ...x, [r.id]: e.target.value }))}
                      aria-label="Rejection reason"
                    />
                    <div className="flex gap-2 shrink-0">
                      <Button
                        variant="outline"
                        className="rounded-full"
                        onClick={() => reject(r)}
                        disabled={
                          !(reasons[r.id] || "").trim() ||
                          bulk !== null ||
                          inFlight.has(`${r.draftType}:${r.id}`)
                        }
                      >
                        Reject
                      </Button>
                      {!mediaApprovalBlocked && (
                        <Button
                          className="rounded-full"
                          onClick={() => approve(r)}
                          disabled={bulk !== null || inFlight.has(`${r.draftType}:${r.id}`)}
                        >
                          Approve
                        </Button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
}
