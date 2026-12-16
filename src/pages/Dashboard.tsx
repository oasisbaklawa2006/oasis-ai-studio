import { BookOpen, Plus, Upload, Wand2, Zap } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { canAccessPage, type PageKey } from "@/lib/permissions";
import { groupByStage, subtitleForRoute } from "@/lib/workflowNav";

const StatCard = ({
  label,
  value,
  hint,
}: {
  label: string;
  value: string | number;
  hint?: string;
}) => (
  <div className="card-elevated p-6">
    <div className="text-xs uppercase tracking-wider text-muted-foreground">{label}</div>
    <div className="font-display text-4xl mt-2 text-primary">{value}</div>
    {hint && <div className="text-xs text-muted-foreground mt-1">{hint}</div>}
  </div>
);

const quickActions = [
  { to: "/products/new/fast", label: "Fast Create", icon: Zap, page: "products" },
  { to: "/products/new", label: "Full editor", icon: Plus, page: "products" },
  { to: "/media", label: "Media Library", icon: Upload, page: "media" },
  { to: "/catalogues", label: "Catalogue Source Intake", icon: BookOpen, page: "catalogues" },
  {
    to: "/admin/catalogue-product-studio",
    label: "Catalogue Product Studio",
    icon: Wand2,
    page: "catalogues",
  },
] satisfies { to: string; label: string; icon: typeof Zap; page: PageKey }[];

const Dashboard = () => {
  const { roles, loading, rolesLoading } = useAuth();
  const actions =
    loading || rolesLoading ? [] : quickActions.filter(({ page }) => canAccessPage(roles, page));
  const [stats, setStats] = useState({ products: 0, media: 0 });

  useEffect(() => {
    let cancelled = false;
    void Promise.all([
      supabase.from("products").select("*", { count: "exact", head: true }),
      supabase.from("product_media").select("*", { count: "exact", head: true }),
    ]).then(([products, media]) => {
      if (!cancelled) setStats({ products: products.count ?? 0, media: media.count ?? 0 });
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <>
      <PageHeader title="Studio Overview" />
      <div className="grid grid-cols-2 gap-4 mb-10">
        <StatCard label="Products" value={stats.products} hint="In master" />
        <StatCard label="Media Assets" value={stats.media} />
      </div>
      {actions.length > 0 && (
        <section>
          <h2 className="font-display text-2xl mb-3">Quick actions</h2>
          {groupByStage(actions).groups.map((group) => (
            <div key={group.stage} className="mb-6">
              <h3 className="mb-2 text-xs uppercase tracking-wider text-muted-foreground">
                {group.label}
              </h3>
              <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {group.items.map((action) => (
                  <Button
                    asChild
                    variant="outline"
                    key={action.to}
                    className="h-auto py-4 justify-start"
                  >
                    <Link to={action.to}>
                      <action.icon className="h-4 w-4 mr-2 text-accent shrink-0" />
                      <span className="text-left">
                        <span className="block">{action.label}</span>
                        {subtitleForRoute(action.to) && (
                          <span className="block whitespace-normal text-xs font-normal text-muted-foreground">
                            {subtitleForRoute(action.to)}
                          </span>
                        )}
                      </span>
                    </Link>
                  </Button>
                ))}
              </div>
            </div>
          ))}
        </section>
      )}
    </>
  );
};

export default Dashboard;
