import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Release check G3-12: staff screens do not print table names, build phases or developer words.
const flatten = (text: string) => text.replace(/\{" "\}/g, " ").replace(/\s+/g, " ");

const RETIRED: [file: string, wording: string][] = [
  ["src/components/CapabilityUnavailable.tsx", "This capability is managed in Oasis Core."],
  ["src/components/CapabilityUnavailable.tsx", "Capability awaiting activation"],
  [
    "src/components/CapabilityUnavailable.tsx",
    "Ask your catalogue administrator to enable the governed capability in Oasis Core. You can continue editing products in AI Studio while it is on hold.",
  ],
  [
    "src/pages/CatalogueSourceIntake.tsx",
    "Stage catalogue documents and candidate rows for governed review. This workspace cannot create products or publish commerce data.",
  ],
  ["src/pages/CatalogueSourceIntake.tsx", "Product creation authority is disabled."],
  [
    "src/pages/CatalogueBuilder.tsx",
    "Governed product selection, templates, price visibility, print validation, and deterministic PDF generation.",
  ],
  ["src/pages/CatalogueBuilder.tsx", "Add governed product…"],
  [
    "src/pages/CatalogueProductStudio.tsx",
    "Governed draft workspace · Product Master is never changed here",
  ],
  [
    "src/pages/CatalogueProductStudio.tsx",
    "1. This app creates and governs the draft (save → submit → approve/reject) shown below.",
  ],
  [
    "src/pages/CatalogueProductStudio.tsx",
    "2. oasis-supabase-core owns the draft/audit schema this app reads and writes.",
  ],
  [
    "src/pages/CatalogueProductStudio.tsx",
    "3. Oasis-Baklawa-Central is meant to consume only an <em>approved, final</em> snapshot — never a raw in-progress draft.",
  ],
  [
    "src/pages/CatalogueProductStudio.tsx",
    "4. oasis-trace should only ever receive final product identity via Central's product master, never directly from this app.",
  ],
  [
    "src/pages/CatalogueProductStudio.tsx",
    "Note: steps 3 and 4 describe the intended design. There is currently no automated connector publishing an approved draft from here into Central — an approved draft stays a governed record in this app until that connector exists.",
  ],
  [
    "src/pages/AIStudio.tsx",
    "A governed operating workspace for product creation, catalogue content, media and human approval.",
  ],
  ["src/pages/AIStudio.tsx", "Work with what is live. See what still needs authority."],
  [
    "src/pages/AIStudio.tsx",
    "Operational tools open directly. Review tools are safe to exercise with acceptance evidence. Provider-backed capabilities remain visibly locked until their backend, security and cost controls are approved.",
  ],
  ["src/pages/AIStudio.tsx", "{summary.operational} operational"],
  ["src/pages/AIStudio.tsx", "{summary.review} require acceptance"],
  ["src/pages/AIStudio.tsx", "{summary.blocked} backend-blocked"],
  [
    "src/pages/AIStudio.tsx",
    "Every available action stays inside the existing role and approval boundaries.",
  ],
  [
    "src/features/aiStudio/aiStudioWorkspace.ts",
    "Create governed product drafts with structured SKU and packaging validation.",
  ],
  [
    "src/features/aiStudio/aiStudioWorkspace.ts",
    "Search the product master, then open the complete authority editor.",
  ],
  [
    "src/features/aiStudio/aiStudioWorkspace.ts",
    "Draft catalogue copy, media direction, localisation and approval evidence.",
  ],
  [
    "src/features/aiStudio/aiStudioWorkspace.ts",
    "Review governed product media and readiness without bypassing product authority.",
  ],
  [
    "src/features/aiStudio/aiStudioWorkspace.ts",
    "Approve or reject contributor drafts through the production approval contract.",
  ],
  [
    "src/features/aiStudio/aiStudioWorkspace.ts",
    "Validate authority exports and submit accepted rows as drafts, never master writes.",
  ],
  [
    "src/features/aiStudio/aiStudioWorkspace.ts",
    "Test governed alias and utterance matching before enabling downstream automation.",
  ],
  [
    "src/features/aiStudio/aiStudioWorkspace.ts",
    "Provider-backed generation remains unavailable until its governed backend is approved.",
  ],
  ["src/features/aiStudio/aiStudioWorkspace.ts", "Acceptance required"],
  ["src/features/aiStudio/aiStudioWorkspace.ts", "Backend required"],
  [
    "src/features/productLanguage/terms.ts",
    "Term type is tracked in AI Studio UI only until language-term schema is deployed.",
  ],
  ["src/components/LabelReadinessPanel.tsx", "Needs a schema change to capture"],
  ["src/features/compliance/ComplianceAiPanel.tsx", "Authority status (persisted fields)"],
  [
    "src/pages/ProductEdit.tsx",
    "Product-level dispatch lead time (Core products.lead_time_days). BOM component lead times stay on BOM rows only.",
  ],
  [
    "src/pages/ProductEdit.tsx",
    "Approval-gated — persists to products.ingredients when saved with compliance approval.",
  ],
  [
    "src/pages/ProductEdit.tsx",
    "Approval-gated — persists to products.allergen_warnings when saved with compliance approval.",
  ],
  [
    "src/pages/ProductEdit.tsx",
    "Approval-gated — persists to products.nutrition_facts when saved with compliance approval.",
  ],
  ["src/pages/ProductEdit.tsx", "API integration note"],
  [
    "src/pages/ResolverPreview.tsx",
    "Phase 2A identify-only sandbox — read-only, no writes, no WhatsApp send/receive.",
  ],
  [
    "src/pages/Settings.tsx",
    "Enable, hide, and test future-ready modules. Secrets stay in backend.",
  ],
  [
    "src/pages/UsersAccess.tsx",
    "Manage approved Studio roles and individual rights using the canonical Oasis Core identity. No permission change is effective without Core approval.",
  ],
  ["src/pages/UsersAccess.tsx", "Studio permission change recorded by Core."],
  ["src/pages/UsersAccess.tsx", "Core inactive / unapproved"],
  [
    "src/components/StudioAal2Gate.tsx",
    "Could not verify the required AAL2 session. Access remains closed.",
  ],
  ["src/components/AliasManager.tsx", "Refresh the canonical product name before saving aliases."],
  [
    "src/features/productGovernance/ProductActionsMenu.tsx",
    "Core archive capability is not available",
  ],
  [
    "src/features/productGovernance/ProductActionsMenu.tsx",
    "Core deletion capability is not available",
  ],
  [
    "src/pages/ProductIntelligenceKnowledge.tsx",
    "Knowledge and learning plane only. Author terminology for Core consumption — not order processing, not activation.",
  ],
  [
    "src/features/operatorInbox/OperatorInboxPanel.tsx",
    "Phase 2F — Meta webhook ingest, realtime inbox, quantity-aware drafts, and read-only draft visibility.",
  ],
  [
    "src/features/operatorInbox/components/DraftVisibilityPanel.tsx",
    "Read-only view of whatsapp_sales_order_drafts and whatsapp_operator_decisions. No order promotion.",
  ],
  [
    "src/features/productAuthority/panels/ProductVariantHierarchyPanel.tsx",
    "product_variants.variant_key",
  ],
  ["src/features/productAuthority/panels/ProductVariantHierarchyPanel.tsx", "Core RLS"],
  ["src/features/productAuthority/panels/ProductVariantHierarchyPanel.tsx", "product_bom_items"],
  ["src/pages/CatalogueSourceIntake.tsx", "CATALOGUE_SOURCE_PRODUCT_CREATION_AUTHORITY ="],
  ["src/pages/ProductIntelligenceKnowledge.tsx", "Catalogue version provenance:"],
];

describe("staff screens use plain words", () => {
  it.each(RETIRED)("%s no longer says %s", (file, wording) => {
    expect(flatten(readFileSync(file, "utf8"))).not.toContain(wording);
  });
});
