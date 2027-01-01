import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Component, lazy, type ReactNode, Suspense } from "react";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { AppLayout } from "@/components/AppLayout";
import { CapabilityUnavailable } from "@/components/CapabilityUnavailable";
import { CatalogueReviewerGate } from "@/components/CatalogueReviewerGate";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import { RoleGate } from "@/components/RoleGate";
import { StudioAal2Gate } from "@/components/StudioAal2Gate";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthProvider } from "@/contexts/AuthContext";

const AIStudio = lazy(() => import("./pages/AIStudio"));
const ApprovalInbox = lazy(() => import("./pages/ApprovalInbox"));
const BuyerBackendReadiness = lazy(() => import("./pages/BuyerBackendReadiness"));
const Auth = lazy(() => import("./pages/Auth"));
const CatalogueBuilder = lazy(() => import("./pages/CatalogueBuilder"));
const CatalogueProductStudio = lazy(() => import("./pages/CatalogueProductStudio"));
const CatalogueSourceIntake = lazy(() => import("./pages/CatalogueSourceIntake"));
const Category1ImportStaging = lazy(() => import("./pages/Category1ImportStaging"));
const Dashboard = lazy(() => import("./pages/Dashboard"));
const DataCorrection = lazy(() => import("./pages/DataCorrection"));
const FastCreateHeroSubmission = lazy(() => import("./pages/FastCreateHeroSubmission"));
const FastCreateProduct = lazy(() => import("./pages/FastCreateProduct"));
const Media = lazy(() => import("./pages/MediaHub"));
const HeroImage = lazy(() => import("./pages/HeroImage"));
const MediaReview = lazy(() => import("./pages/MediaReview"));
const NotFound = lazy(() => import("./pages/NotFound"));
const OperatorInbox = lazy(() => import("./pages/OperatorInbox"));
const PilotAliasReview = lazy(() => import("./pages/PilotAliasReview"));
const PilotReadinessDashboard = lazy(() => import("./pages/PilotReadinessDashboard"));
const ProductEdit = lazy(() => import("./pages/ProductEdit"));
const ProductMediaDeepLink = lazy(() =>
  import("./pages/ProductEditDeepLinks").then((m) => ({ default: m.ProductMediaDeepLink })),
);
const ProductAliasesDeepLink = lazy(() =>
  import("./pages/ProductEditDeepLinks").then((m) => ({ default: m.ProductAliasesDeepLink })),
);
const Products = lazy(() => import("./pages/Products"));
const ProductIntelligenceKnowledge = lazy(() => import("./pages/ProductIntelligenceKnowledge"));
const ProductQualityQueue = lazy(() => import("./pages/ProductQualityQueue"));
const ResolverPreview = lazy(() => import("./pages/ResolverPreview"));
const Settings = lazy(() => import("./pages/Settings"));
const UsersAccess = lazy(() => import("./pages/UsersAccess"));
const Testing = lazy(() => import("./pages/Testing"));

const RouteFallback = () => (
  <div
    role="status"
    aria-live="polite"
    className="flex min-h-[40vh] items-center justify-center text-sm text-muted-foreground"
  >
    Loading workspace…
  </div>
);

class AIStudioRouteBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (this.state.failed) {
      return (
        <div role="alert" className="space-y-3 p-6">
          <p>AI Studio could not be loaded. Reload to try again.</p>
          <button
            type="button"
            className="underline"
            onClick={() => {
              window.location.reload();
            }}
          >
            Reload AI Studio
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
      staleTime: 60_000,
    },
  },
});

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <BrowserRouter>
        <AuthProvider>
          <Suspense fallback={<RouteFallback />}>
            <Routes>
              <Route path="/auth" element={<Auth />} />
              <Route
                path="/c/:slug"
                element={
                  <main>
                    <CapabilityUnavailable
                      title="Public Catalogue"
                      publicView
                      capability="the governed catalogues table"
                    />
                  </main>
                }
              />
              <Route element={<ProtectedRoute />}>
                <Route element={<AppLayout />}>
                  <Route
                    path="/"
                    element={
                      <RoleGate page="dashboard">
                        <Dashboard />
                      </RoleGate>
                    }
                  />
                  <Route
                    path="/products"
                    element={
                      <RoleGate page="products">
                        <Products />
                      </RoleGate>
                    }
                  />
                  <Route
                    path="/products/new/fast/media"
                    element={
                      <RoleGate page="products">
                        <FastCreateHeroSubmission />
                      </RoleGate>
                    }
                  />
                  <Route
                    path="/products/new/fast"
                    element={
                      <RoleGate page="products">
                        <FastCreateProduct />
                      </RoleGate>
                    }
                  />
                  <Route
                    path="/products/quality-queue"
                    element={
                      <RoleGate page="products">
                        <ProductQualityQueue />
                      </RoleGate>
                    }
                  />
                  <Route
                    path="/products/:id/media"
                    element={
                      <RoleGate page="products">
                        <ProductMediaDeepLink />
                      </RoleGate>
                    }
                  />
                  <Route
                    path="/products/:id/aliases"
                    element={
                      <RoleGate page="products">
                        <ProductAliasesDeepLink />
                      </RoleGate>
                    }
                  />
                  <Route
                    path="/products/:id"
                    element={
                      <RoleGate page="products">
                        <ProductEdit />
                      </RoleGate>
                    }
                  />
                  <Route
                    path="/media"
                    element={
                      <RoleGate page="media">
                        <Media />
                      </RoleGate>
                    }
                  />
                  <Route
                    path="/media/hero"
                    element={
                      <RoleGate page="media">
                        <HeroImage />
                      </RoleGate>
                    }
                  />
                  <Route
                    path="/media/review"
                    element={
                      <CatalogueReviewerGate>
                        <MediaReview />
                      </CatalogueReviewerGate>
                    }
                  />
                  <Route
                    path="/catalogues"
                    element={
                      <RoleGate page="catalogues">
                        <CatalogueSourceIntake />
                      </RoleGate>
                    }
                  />
                  <Route
                    path="/admin/catalogue-builder"
                    element={
                      <RoleGate page="catalogues">
                        <CatalogueBuilder />
                      </RoleGate>
                    }
                  />
                  <Route
                    path="/admin/catalogue-product-studio"
                    element={
                      <RoleGate page="catalogues">
                        <CatalogueProductStudio />
                      </RoleGate>
                    }
                  />
                  <Route
                    path="/ai-studio"
                    element={
                      <RoleGate page="ai_studio">
                        <AIStudioRouteBoundary>
                          <Suspense fallback={<RouteFallback />}>
                            <AIStudio />
                          </Suspense>
                        </AIStudioRouteBoundary>
                      </RoleGate>
                    }
                  />
                  <Route
                    path="/settings"
                    element={
                      <RoleGate page="settings">
                        <Settings />
                      </RoleGate>
                    }
                  />
                  <Route
                    path="/settings/users"
                    element={
                      <StudioAal2Gate>
                        <UsersAccess />
                      </StudioAal2Gate>
                    }
                  />
                  <Route
                    path="/admin/buyer-backend-readiness"
                    element={
                      <RoleGate page="settings">
                        <BuyerBackendReadiness />
                      </RoleGate>
                    }
                  />
                  {/* Nothing behind these works yet, so production builds do not serve them (P2-08). */}
                  {import.meta.env.DEV && (
                    <>
                      <Route
                        path="/tags"
                        element={
                          <RoleGate page="tags">
                            <CapabilityUnavailable
                              title="Tags"
                              capability="the tags master table"
                            />
                          </RoleGate>
                        }
                      />
                      <Route
                        path="/catalogues/:id"
                        element={
                          <RoleGate page="catalogues">
                            <CapabilityUnavailable
                              title="Catalogue Detail"
                              capability="the governed catalogues table"
                            />
                          </RoleGate>
                        }
                      />
                      <Route
                        path="/catalogues/:id/proposal"
                        element={
                          <RoleGate page="catalogues">
                            <CapabilityUnavailable
                              title="Catalogue Proposal"
                              capability="the governed catalogues table"
                            />
                          </RoleGate>
                        }
                      />
                      <Route
                        path="/hampers"
                        element={
                          <RoleGate page="hampers">
                            <CapabilityUnavailable
                              title="Hampers & BOM"
                              capability="the hampers persistence tables"
                            />
                          </RoleGate>
                        }
                      />
                      <Route
                        path="/ingredients"
                        element={
                          <RoleGate page="ingredients">
                            <CapabilityUnavailable
                              title="Ingredients & Nutrition"
                              capability="the ingredients and nutrition tables"
                            />
                          </RoleGate>
                        }
                      />
                      <Route
                        path="/labels"
                        element={
                          <RoleGate page="labels">
                            <CapabilityUnavailable
                              title="Labels"
                              capability="the labels and nutrition tables"
                            />
                          </RoleGate>
                        }
                      />
                      <Route
                        path="/label-queue"
                        element={
                          <RoleGate page="labels">
                            <CapabilityUnavailable
                              title="Label Queue"
                              capability="the labels workflow tables"
                            />
                          </RoleGate>
                        }
                      />
                      <Route
                        path="/testing"
                        element={
                          <RoleGate page="testing">
                            <Testing />
                          </RoleGate>
                        }
                      />
                      <Route
                        path="/testing/pilot-readiness"
                        element={
                          <RoleGate page="testing">
                            <PilotReadinessDashboard />
                          </RoleGate>
                        }
                      />
                      <Route
                        path="/testing/pilot-aliases"
                        element={
                          <RoleGate page="testing">
                            <PilotAliasReview />
                          </RoleGate>
                        }
                      />
                      <Route
                        path="/audit-log"
                        element={
                          <RoleGate page="audit_log">
                            <CapabilityUnavailable
                              title="Activation Audit Log"
                              capability="the feature activation audit table"
                            />
                          </RoleGate>
                        }
                      />
                    </>
                  )}
                  <Route
                    path="/approvals"
                    element={
                      <CatalogueReviewerGate>
                        <ApprovalInbox />
                      </CatalogueReviewerGate>
                    }
                  />
                  <Route
                    path="/data-correction"
                    element={
                      <RoleGate page="data_correction">
                        <DataCorrection />
                      </RoleGate>
                    }
                  />
                  <Route
                    path="/admin/resolver-preview"
                    element={
                      <RoleGate page="testing">
                        <ResolverPreview />
                      </RoleGate>
                    }
                  />
                  <Route
                    path="/admin/product-intelligence"
                    element={
                      <RoleGate page="product_intelligence">
                        <ProductIntelligenceKnowledge />
                      </RoleGate>
                    }
                  />
                  <Route
                    path="/admin/operator-inbox"
                    element={
                      <RoleGate page="testing">
                        <OperatorInbox />
                      </RoleGate>
                    }
                  />
                  <Route
                    path="/admin/import/category-1"
                    element={
                      <RoleGate page="category1_import">
                        <Category1ImportStaging />
                      </RoleGate>
                    }
                  />
                </Route>
              </Route>
              <Route path="*" element={<NotFound />} />
            </Routes>
          </Suspense>
        </AuthProvider>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
