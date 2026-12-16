import { useEffect, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";

type RpcResult = { data: unknown; error: { message: string } | null };

/**
 * Whether the signed-in user holds `ai_studio.ai.use`. `null` while loading or when the check
 * cannot be completed — callers must treat null as "not yet allowed" (the server still enforces).
 */
export function useAiUsePermission(): boolean | null | "error" {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const [allowed, setAllowed] = useState<boolean | null | "error">(null);

  useEffect(() => {
    let cancelled = false;
    setAllowed(null);
    if (!userId) return;
    const rpc = supabase.rpc.bind(supabase) as unknown as (
      name: string,
      args: Record<string, unknown>,
    ) => Promise<RpcResult>;
    void rpc("has_ai_studio_permission_v1", { p_key: "ai_studio.ai.use" })
      .then(({ data, error }) => {
        if (cancelled) return;
        setAllowed(!error && typeof data === "boolean" ? data : "error");
      })
      .catch(() => {
        if (!cancelled) setAllowed("error");
      });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  return allowed;
}
