export const MEDIA_AUDIENCES = ["consumer_catalogue", "b2b_portal", "internal_only"] as const;
export type MediaAudience = (typeof MEDIA_AUDIENCES)[number];

const AUDIENCE_INFO = new Map<MediaAudience, { label: string; help: string }>(
  Object.entries({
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
  } as Record<MediaAudience, { label: string; help: string }>) as [
    MediaAudience,
    { label: string; help: string },
  ][],
);

export function audienceInfo(a: MediaAudience): { label: string; help: string } {
  return AUDIENCE_INFO.get(a) ?? { label: a, help: "" };
}

export function isMediaAudience(v: unknown): v is MediaAudience {
  return typeof v === "string" && (MEDIA_AUDIENCES as readonly string[]).includes(v);
}
