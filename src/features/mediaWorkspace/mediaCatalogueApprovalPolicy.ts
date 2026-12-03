import { isMediaPromotionEnabled, isStagedPromotionCandidate } from "./mediaPromotion";

/**
 * Core #406 deployed the media approval mapping. The reviewer-gated UI can call the
 * canonical RPC; backend reviewer authorization and atomic pending-state checks remain authoritative.
 */
export const MEDIA_CATALOGUE_APPROVAL_BLOCKED_MESSAGE =
  "This media requires verified publication from private staging before approval. Review and rejection remain available.";

export function isMediaCatalogueApprovalAvailable(): boolean {
  return true;
}

/** True when Approval Inbox / Media Review must hide the Approve action for a media draft. */
export function isMediaDraftApprovalUiBlocked(
  draftType: string,
  payload?: Record<string, unknown> | null,
): boolean {
  if (draftType !== "media") return false;
  if (!isMediaCatalogueApprovalAvailable()) return true;
  if (!payload) return false;
  // With governed promotion enabled (Core catalogue-media-promote released), a staged object at the governed layout is
  // approved through that function, which re-verifies provenance and copies the bytes. Anything else stays blocked below.
  if (isMediaPromotionEnabled() && isStagedPromotionCandidate(payload)) return false;
  // The current Core approval mapping ignores Storage provenance. Until its
  // publication contract is implemented, never submit these drafts as though
  // approval would promote the bytes or turn a bearer URL into a durable URL.
  // PostgREST/Core treats any explicit nonempty storage path as private
  // provenance, including values that happen to be falsy in JavaScript.
  const hasStoragePath = (path: unknown) => path != null && String(path) !== "";
  if (hasStoragePath(payload.storage_path) || hasStoragePath(payload.storagePath)) return true;
  const inStaging = (bucket: unknown) =>
    typeof bucket === "string" && bucket.trim().toLowerCase() === "product-media-staging";
  if (inStaging(payload.bucket_id) || inStaging(payload.storage_bucket)) return true;
  const value = payload.file_url ?? payload.fileUrl;
  // A metadata-only update may inherit an existing durable URL from Core.
  // An explicitly supplied malformed reference is never a publishable URL.
  if (value == null) return false;
  if (typeof value !== "string") return true;
  // PostgreSQL btrim() strips ordinary surrounding spaces, not arbitrary
  // whitespace. URL() silently strips other ASCII whitespace and can mask a
  // noncanonical host or traversing path, so only trim what Core trims.
  const rawUrl = value.replace(/^ +| +$/g, "");
  if (!rawUrl || /\s/.test(rawUrl)) return true;
  // Require an explicit authority before any of the raw-string checks below.
  // URL() normalizes a special scheme without "//" (e.g. "https:example.org")
  // into "https://example.org/", which would otherwise let such a value skip
  // the raw-path/raw-authority checks entirely (they require literal "://").
  if (!/^https?:\/\/[^/?#]/i.test(rawUrl)) return true;
  // Core #588 checks the URL's *request path* only for raw dot segments.
  // Query/fragment text is not a filesystem path and must not cause an
  // over-block; URL() normalizes traversal, so inspect raw path first.
  const rawPath = /^(?:https?):\/\/[^/?#]+([^?#]*)/i.exec(rawUrl)?.[1] ?? "";
  if (rawUrl.includes("%") || rawUrl.includes("\\") || /(^|\/)\.{1,2}(\/|$)/.test(rawPath))
    return true;

  // WHATWG URL() canonicalizes hex, octal, short and overflowing numeric
  // hostnames before returning hostname. Core #588 rejects the unnormalized
  // authority, so inspect it first rather than making its UI approval unsafe.
  const rawAuthority = /^(?:https?):\/\/([^/?#]+)/i.exec(rawUrl)?.[1] ?? "";
  const rawPort = /:([0-9]+)$/.exec(rawAuthority)?.[1];
  if (rawPort && (rawPort.length > 5 || Number(rawPort) < 1 || Number(rawPort) > 65535))
    return true;
  if (rawAuthority && !rawAuthority.startsWith("[")) {
    const rawHost = rawAuthority.split(":")[0];
    const lastHostLabel = rawHost.replace(/\.+$/, "");
    if (/(^|\.)(0x[0-9a-z]*|[0-9]+)$/i.test(lastHostLabel)) {
      // The only accepted numeric-host spelling is canonical dotted-decimal
      // IPv4 with four octets in range, no leading zeros or trailing dot.
      if (
        !/^(0|[1-9][0-9]{0,2})(\.(0|[1-9][0-9]{0,2})){3}$/.test(rawHost) ||
        rawHost.split(".").some((octet) => Number(octet) > 255)
      )
        return true;
    }
  }
  try {
    const url = new URL(rawUrl);
    if (
      !["http:", "https:"].includes(url.protocol) ||
      !url.hostname ||
      url.username ||
      url.password
    )
      return true;
    const path = url.pathname.toLowerCase();
    // Keep parity with Core's effective-reference hold: signed/authenticated
    // object AND image-transform routes are private. A staging-like word in
    // an unrelated public CDN filename is not a Storage bucket segment.
    return (
      /storage\/v1\/(object|render\/image)\/(sign|authenticated)\//.test(path) ||
      /storage\/v1\/(object|render\/image)\/(public|sign|authenticated)\/product-media-staging(\/|$)/.test(
        path,
      )
    );
  } catch {
    // Invalid references cannot establish publication either.
    return true;
  }
}
