import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";

type RpcResult = { data: unknown; error: { message: string } | null };
export type KnowledgeListRpc = (name: string, args?: Record<string, unknown>) => Promise<RpcResult>;

type KnowledgeList = {
  id: string;
  lifecycle: string;
  product_count: number;
  alias_count: number;
  created_at: string;
  created_by_me: boolean;
  can_activate: boolean;
};

const STATE: Record<string, string> = {
  DRAFT: "Waiting for review",
  REVIEWED: "Waiting for approval",
  APPROVED: "Approved, not in use",
  PUBLISHED: "Published, not in use",
  ACTIVE: "In use by WhatsApp",
  SUPERSEDED: "Replaced",
};

const defaultRpc: KnowledgeListRpc = async (name, args) => {
  const client = supabase as unknown as {
    rpc: (fn: string, params?: Record<string, unknown>) => Promise<RpcResult>;
  };
  return client.rpc(name, args);
};

/** The next step this person can take on a list; Core checks the authority again. */
function nextStep(list: KnowledgeList): { label: string; rpc: string } | null {
  if (list.lifecycle === "DRAFT" && !list.created_by_me) {
    return { label: "Mark reviewed", rpc: "whatsapp_review_intelligence_knowledge_snapshot" };
  }
  if (list.lifecycle === "REVIEWED") {
    return { label: "Approve", rpc: "whatsapp_approve_intelligence_knowledge_snapshot" };
  }
  if (list.lifecycle === "APPROVED" && list.can_activate) {
    return { label: "Use for WhatsApp", rpc: "whatsapp_admin_activate_intelligence_knowledge_v1" };
  }
  return null;
}

/** The product lists sent to Core, and the steps that put one into use by the WhatsApp AI. */
export default function KnowledgeLists({
  rpc = defaultRpc,
  refreshKey = "",
}: {
  rpc?: KnowledgeListRpc;
  refreshKey?: string;
}) {
  const [lists, setLists] = useState<KnowledgeList[] | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const { data, error } = await rpc("whatsapp_list_intelligence_knowledge_v1");
    setUnavailable(Boolean(error));
    setLists(Array.isArray(data) ? (data as KnowledgeList[]) : []);
  }, [rpc]);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  const run = async (name: string, id: string) => {
    setBusy(true);
    setFailure(null);
    const { error } = await rpc(name, { p_snapshot_id: id });
    if (error) setFailure(error.message);
    await load();
    setBusy(false);
  };

  return (
    <div className="rounded border p-3 space-y-2 text-sm">
      <p className="font-medium">Product lists in Core</p>
      {unavailable ? (
        <p className="text-muted-foreground">This list is not available yet.</p>
      ) : null}
      {!unavailable && lists?.length === 0 ? (
        <p className="text-muted-foreground">Nothing has been submitted.</p>
      ) : null}
      {lists?.map((list) => {
        const step = nextStep(list);
        return (
          <div
            key={list.id}
            className="flex flex-wrap items-center justify-between gap-2 border-t pt-2"
          >
            <span>
              {new Date(list.created_at).toLocaleDateString("en-IN")} · {list.product_count}{" "}
              products · {list.alias_count} other names · {STATE[list.lifecycle] ?? list.lifecycle}
              {list.lifecycle === "DRAFT" && list.created_by_me
                ? ". Another person must review it."
                : ""}
            </span>
            {step ? (
              <Button
                type="button"
                size="sm"
                disabled={busy}
                onClick={() => void run(step.rpc, list.id)}
              >
                {step.label}
              </Button>
            ) : null}
          </div>
        );
      })}
      {failure ? (
        <p role="alert" className="text-destructive">
          {failure}
        </p>
      ) : null}
    </div>
  );
}
