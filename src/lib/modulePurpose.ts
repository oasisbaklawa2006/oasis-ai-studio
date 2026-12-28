export const MODULE_PURPOSES: Record<string, string> = {
  "/": "Your operational overview: product totals, readiness signals and shortcuts into daily work.",
  "/products":
    "Search and review the governed product master, then open Fast Create or the Full Editor.",
  "/products/quality-queue":
    "Staff quality queue for missing price, weight, GST/HSN, photos, and duplicate names — operator values only, no AI invention.",
  "/admin/import/category-1":
    "Add many products at once from an Excel or CSV file. Each product waits for approval before anything changes.",
  "/media": "Review and manage governed product imagery and media-readiness evidence.",
  "/media/review":
    "Review catalogue media submissions with payload-only previews. Rejections remain available while Core approval mapping is unfinished.",
  "/tags": "Manage the controlled product tag catalogue when its production backend is available.",
  "/catalogues":
    "Stage and inspect catalogue source documents as review evidence. This workspace cannot create products, approve prices or publish website commerce.",
  "/admin/catalogue-builder":
    "Assemble products into curated collections and export catalogue material after backend approval.",
  "/admin/catalogue-product-studio":
    "Create product copy, localisation, media direction and approval-ready catalogue content.",
  "/hampers": "Build hamper compositions and governed bill-of-material relationships.",
  "/ingredients":
    "Maintain ingredient, allergen and nutrition authority used by products and labels.",
  "/labels": "Prepare governed product label content from approved product and compliance data.",
  "/label-queue": "Review label jobs awaiting validation, approval or print hand-off.",
  "/data-correction":
    "Inspect and repair governed product-authority data without bypassing audit controls.",
  "/ai-studio":
    "Launch operational AI Studio workspaces and see which capabilities still require approval.",
  "/admin/buyer-backend-readiness":
    "Inspect governed Buyer publication, pricing, private-label, packaging and Oasis Connect readiness without exposing secrets or internal costs.",
  "/testing":
    "Run operator readiness checks and review evidence before enabling production capabilities.",
  "/settings": "Inspect capability configuration and controlled activation status.",
  "/audit-log":
    "Review the governed activation history when its production audit table is available.",
  "/approvals":
    "Approve or reject contributor drafts through the production catalogue-approval contract.",
};

export const modulePurpose = (path: string): string =>
  MODULE_PURPOSES[path] ?? "Open this governed Oasis Catalogue Studio module.";
