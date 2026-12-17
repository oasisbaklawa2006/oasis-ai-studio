export const MEDIA_AUDIENCES = ["consumer_catalogue", "b2b_portal", "internal_only"] as const;
export type MediaAudience = (typeof MEDIA_AUDIENCES)[number];

export const MEDIA_AUDIENCE_LABEL: Record<MediaAudience, { label: string; help: string }> = {
  consumer_catalogue: {
    label: "Consumer catalogue",
    help: "Bateel-style retail imagery shown to shoppers.",
  },
  b2b_portal: {
    label: "B2B portal",
    help: "Descriptive carton and specification imagery for trade buyers.",
  },
  internal_only: {
    label: "Internal only",
    help: "Proofs, quotes and working files. Never shown outside the team.",
  },
};

export function isMediaAudience(v: unknown): v is MediaAudience {
  return typeof v === "string" && (MEDIA_AUDIENCES as readonly string[]).includes(v);
}
