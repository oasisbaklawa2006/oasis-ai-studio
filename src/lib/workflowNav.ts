/**
 * Workflow grouping for navigation + dashboard. Only presentation: route URLs, labels, RBAC and
 * feature-flag checks stay exactly as defined in AppLayout.
 */
export type WorkflowStage = "create" | "review" | "studio" | "admin";

const WORKFLOW_STAGE_LABELS: Record<WorkflowStage, string> = {
  create: "Create / Intake",
  review: "Review & Approve",
  studio: "Catalogue & Media Studio",
  admin: "Admin & Setup",
};

const WORKFLOW_STAGE_ORDER: readonly WorkflowStage[] = ["create", "review", "studio", "admin"];

const STAGE_BY_ROUTE: Record<string, WorkflowStage> = {
  "/products": "create",
  "/products/new/fast": "create",
  "/products/quality-queue": "create",
  "/products/new": "create",
  "/admin/import/category-1": "create",
  "/catalogues": "create",
  "/data-correction": "create",
  "/approvals": "review",
  "/media/review": "review",
  "/admin/catalogue-product-studio": "studio",
  "/admin/catalogue-builder": "studio",
  "/media": "studio",
  "/ai-studio": "studio",
  "/admin/buyer-backend-readiness": "admin",
  "/testing": "admin",
  "/settings": "admin",
  "/settings/users": "admin",
};

/** One-line, plain-English hint shown under the label. */
const ROUTE_SUBTITLES: Record<string, string> = {
  "/": "Today's overview",
  "/products": "Find a product or start a new one",
  "/products/new/fast": "Add a product in a minute",
  "/products/quality-queue": "Fix missing product facts in bulk",
  "/products/new": "Enter every detail yourself",
  "/admin/import/category-1": "Upload a prepared product file",
  "/catalogues": "Bring in a supplier or source catalogue",
  "/data-correction": "Fix wrong product data safely",
  "/approvals": "Approve or reject submitted products",
  "/media/review": "Check submitted photos",
  "/admin/catalogue-product-studio": "Write copy and get products ready",
  "/admin/catalogue-builder": "Group products into catalogues",
  "/media": "All product photos in one place",
  "/ai-studio": "AI tools for images and content",
  "/admin/buyer-backend-readiness": "Is the buyer app ready?",
  "/testing": "Pre-launch checks",
  "/settings": "Switch features on or off",
  "/settings/users": "Who can use the Studio",
};

export const stageForRoute = (to: string): WorkflowStage | null => STAGE_BY_ROUTE[to] ?? null;
export const subtitleForRoute = (to: string): string | null => ROUTE_SUBTITLES[to] ?? null;

export type StageGroup<T> = { stage: WorkflowStage; label: string; items: T[] };

/**
 * Splits items into the ungrouped home link (Dashboard) and ordered stage groups. Unknown routes
 * fall into Admin & Setup so nothing disappears from the menu.
 */
export function groupByStage<T extends { to: string }>(
  items: readonly T[],
): { home: T[]; groups: StageGroup<T>[] } {
  const home = items.filter((i) => i.to === "/");
  const rest = items.filter((i) => i.to !== "/");
  const visible = WORKFLOW_STAGE_ORDER.map((stage) => ({
    stage,
    items: rest.filter((i) => (stageForRoute(i.to) ?? "admin") === stage),
  })).filter((g) => g.items.length > 0);
  // Numbers come from what is actually rendered, so a hidden stage never leaves a gap.
  let n = 0;
  const groups = visible.map((g) => ({
    ...g,
    label:
      g.stage === "admin"
        ? WORKFLOW_STAGE_LABELS.admin
        : `${++n}. ${WORKFLOW_STAGE_LABELS[g.stage]}`,
  }));
  return { home, groups };
}
