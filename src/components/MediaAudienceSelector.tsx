import { useState } from "react";
import { toast } from "sonner";
import {
  isMediaAudience,
  MEDIA_AUDIENCE_LABEL,
  MEDIA_AUDIENCES,
  type MediaAudience,
} from "@/features/productBuilder/mediaAudience";
import { useProductBuilderContract } from "@/features/productBuilder/useContract";
import { supabase } from "@/integrations/supabase/client";

type Props = { mediaId: string; value: unknown; canEdit: boolean };

/**
 * Per-asset audience (Core `product_media.audience`). Only renders once Core's contract is
 * applied; a refused write (RLS) is reported and the previous value is kept.
 */
export function MediaAudienceSelector({ mediaId, value, canEdit }: Props) {
  const contract = useProductBuilderContract();
  const [audience, setAudience] = useState<MediaAudience | "">(isMediaAudience(value) ? value : "");
  const [saving, setSaving] = useState(false);
  if (contract !== "available") return null;

  const change = async (next: MediaAudience) => {
    const previous = audience;
    setAudience(next);
    setSaving(true);
    const { error } = await (
      supabase as unknown as {
        from: (t: string) => {
          update: (v: Record<string, unknown>) => {
            eq: (k: string, v: string) => PromiseLike<{ error: { message: string } | null }>;
          };
        };
      }
    )
      .from("product_media")
      .update({ audience: next })
      .eq("id", mediaId);
    setSaving(false);
    if (error) {
      setAudience(previous);
      toast.error("Audience was not changed. Your role may not allow editing media audience.");
    }
  };

  const info = audience ? MEDIA_AUDIENCE_LABEL[audience] : null;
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
        onChange={(e) => void change(e.target.value as MediaAudience)}
      >
        {audience === "" && <option value="">Choose audience</option>}
        {MEDIA_AUDIENCES.map((a) => (
          <option key={a} value={a}>
            {MEDIA_AUDIENCE_LABEL[a].label}
          </option>
        ))}
      </select>
      {info && <p className="type-caption text-muted-foreground">{info.help}</p>}
    </div>
  );
}
