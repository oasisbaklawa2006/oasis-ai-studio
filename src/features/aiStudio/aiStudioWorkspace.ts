export type WorkspaceStatus = "operational" | "review" | "blocked";

export type AiStudioWorkspace = {
  title: string;
  description: string;
  href: string | null;
  status: WorkspaceStatus;
  statusLabel: string;
  nextAction: string;
};

export const AI_STUDIO_WORKSPACES: AiStudioWorkspace[] = [
  {
    title: "Product creation",
    description: "Create product drafts, with SKU and packaging checks.",
    href: "/products/new/fast",
    status: "operational",
    statusLabel: "Operational",
    nextAction: "Create product",
  },
  {
    title: "Full product editor",
    description: "Find a product, then edit all of its details.",
    href: "/products",
    status: "operational",
    statusLabel: "Operational",
    nextAction: "Open products",
  },
  {
    title: "Catalogue product studio",
    description: "Write catalogue text, photo notes and translations for approval.",
    href: "/admin/catalogue-product-studio",
    status: "operational",
    statusLabel: "Operational",
    nextAction: "Open studio",
  },
  {
    title: "Media workspace",
    description: "Check product photos and what is still missing.",
    href: "/media",
    status: "operational",
    statusLabel: "Operational",
    nextAction: "Review media",
  },
  {
    title: "Approval inbox",
    description: "Approve or reject drafts sent by your team.",
    href: "/approvals",
    status: "operational",
    statusLabel: "Operational",
    nextAction: "Review drafts",
  },
  {
    title: "Category-1 import",
    description: "Check a product file and send its rows for approval.",
    href: "/admin/import/category-1",
    status: "review",
    statusLabel: "To be checked",
    nextAction: "Stage import",
  },
  {
    title: "Product resolver",
    description: "Try how a customer's words match your products.",
    href: "/admin/resolver-preview",
    status: "review",
    statusLabel: "Review tool",
    nextAction: "Test resolver",
  },
  {
    title: "Image generation and reel production",
    description: "Making images and reels with AI is not available yet.",
    href: null,
    status: "blocked",
    statusLabel: "Locked",
    nextAction: "Not available",
  },
];

export const summarizeAiStudioWorkspaces = (workspaces = AI_STUDIO_WORKSPACES) => ({
  operational: workspaces.filter((workspace) => workspace.status === "operational").length,
  review: workspaces.filter((workspace) => workspace.status === "review").length,
  blocked: workspaces.filter((workspace) => workspace.status === "blocked").length,
});
