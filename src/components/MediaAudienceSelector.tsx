import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
  audienceInfo,
  isMediaAudience,
  MEDIA_AUDIENCES,
  type MediaAudience,
} from "@/features/productBuilder/mediaAudience";
import { useProductBuilderContract } from "@/features/productBuilder/useContract";
import { supabase } from "@/integrations/supabase/client";

type Props = {
  mediaId: string;
  /** Authoritative stored audience for this asset. */
  value: unknown;
  /** True only for roles that write product media directly (never draft contributors). */
  canEdit: boolean;
  /** Called with the confirmed audience after a successful write. */
  onChanged?: (audience: MediaAudience) => void;
};

type UpdateClient = {
  from: (t: string) => {
    update: (v: Record<string, unknown>) => {
      eq: (
        k: string,
        v: string,
      ) => {
        select: (c: string) => PromiseLike<{
          data: unknown[] | null;
          error: { message: string } | null;
        }>;
      };
    };
  };
};

/**
 * Per-asset audience (Core `product_media.audience`). Only renders once Core's contract is
 * applied. A write that errors, or matches no row (policy refusal), keeps the previous value.
 */
export function MediaAudienceSelector({ mediaId, value, canEdit, onChanged }: Props) {
  const { state } = useProductBuilderContract();
  const authoritative: MediaAudience | "" = isMediaAudience(value) ? value : "";
  const [audience, setAudience] = useState<MediaAudience | "">(authoritative);
  const [saving, setSaving] = useState(false);

  // Follow authoritative changes whenever no edit is in flight.
  useEffect(() => {
    if (!saving) setAudience(authoritative);
  }, [authoritative, saving]);

  if (state !== "available") return null;

  const change = async (next: MediaAudience) => {
    if (saving) return;
    const previous = audience;
    setAudience(next);
    setSaving(true);
    const { data, error } = await (supabase as unknown as UpdateClient)
      .from("product_media")
      .update({ audience: next })
      .eq("id", mediaId)
      .select("id");
    setSaving(false);
    if (error || !data || data.length === 0) {
      setAudience(previous);
      toast.error("Audience was not changed. Your role may not allow editing media audience.");
      return;
    }
    onChanged?.(next);
  };

  const info = audience ? audienceInfo(audience) : null;
  return (
    <div className="p-2 space-y-1 bg-card border-t">
      <label className="type-eyebrow text-muted-foreground block" htmlFor={`audience-${mediaId}`}>
        Audience
      </label>
      <select
        id={`audience-${mediaId}`}
        className="w-full h-8 px-2 rounded-md border bg-background type-meta"
        value={audience}
        disabled={!canEdit || saving}
        onChange={(e) => {
          void change(e.target.value as MediaAudience);
        }}
      >
        {audience === "" && <option value="">Choose audience</option>}
        {MEDIA_AUDIENCES.map((a) => (
          <option key={a} value={a}>
            {audienceInfo(a).label}
          </option>
        ))}
      </select>
      {info && <p className="type-caption text-muted-foreground">{info.help}</p>}
    </div>
  );
}
