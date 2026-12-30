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

type Count = number | "failed" | null;

const Dashboard = () => {
  const { roles, loading, rolesLoading } = useAuth();
  const actions =
    loading || rolesLoading ? [] : quickActions.filter(({ page }) => canAccessPage(roles, page));
  // null = not read yet; "failed" = the read did not succeed, so no number is shown.
  const [stats, setStats] = useState<{ products: Count; media: Count }>({
    products: null,
    media: null,
  });
  const [attempt, setAttempt] = useState(0);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `attempt` is the manual retry trigger
  useEffect(() => {
    let cancelled = false;
    const read = (table: "products" | "product_media") =>
      Promise.resolve(supabase.from(table).select("*", { count: "exact", head: true })).then(
        ({ count, error }): Count => (error || count === null ? "failed" : count),
        (): Count => "failed",
      );
    setStats({ products: null, media: null });
    void Promise.all([read("products"), read("product_media")]).then(([products, media]) => {
      if (!cancelled) setStats({ products, media });
    });
    return () => {
      cancelled = true;
    };
  }, [attempt]);
  const shown = (value: Count) =>
    value === null ? "…" : value === "failed" ? "Unavailable" : value;
  const failed = stats.products === "failed" || stats.media === "failed";

  return (
    <>
      <PageHeader title="Studio Overview" />
      <div className="grid grid-cols-2 gap-4 mb-4">
        <StatCard label="Products" value={shown(stats.products)} hint="In master" />
        <StatCard label="Media Assets" value={shown(stats.media)} />
      </div>
      <div className="mb-10">
        {failed && (
          <p role="alert" className="text-sm text-destructive">
            The counts could not be read.{" "}
            <button
              type="button"
              className="underline"
              onClick={() => {
                setAttempt((n) => n + 1);
              }}
            >
              Retry
            </button>
          </p>
        )}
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
