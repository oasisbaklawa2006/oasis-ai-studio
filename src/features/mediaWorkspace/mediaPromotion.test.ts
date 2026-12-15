import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isMediaDraftApprovalUiBlocked } from "./mediaCatalogueApprovalPolicy";
import {
  interpretPromotionBody,
  isMediaPromotionEnabled,
  isStagedPromotionCandidate,
  promoteMediaSubmission,
} from "./mediaPromotion";
import { approveMediaSubmission } from "./mediaReviewDesk";

const invoke = vi.hoisted(() => vi.fn());
const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/integrations/supabase/client", () => ({ supabase: { functions: { invoke }, rpc } }));

const DRAFT = "a1b2c3d4-1111-4111-8111-abcdefabcdef";
const PRODUCT = "c0ffee00-2222-4222-8222-fedcbafedcba";
const PROMOTED = `products/${PRODUCT}/promoted/${DRAFT}.jpg`;
const staged = {
  product_id: PRODUCT,
  storage_path: `products/${PRODUCT}/submissions/photo.jpg`,
  bucket_id: "product-media-staging",
};

beforeEach(() => {
  invoke.mockReset();
  rpc.mockReset();
});
afterEach(() => vi.unstubAllEnvs());

describe("promotion flag is fail-closed", () => {
  it("is on only for the exact string true", () => {
    expect(isMediaPromotionEnabled({})).toBe(false);
    expect(isMediaPromotionEnabled({ VITE_MEDIA_PROMOTION_ENABLED: "TRUE" })).toBe(false);
    expect(isMediaPromotionEnabled({ VITE_MEDIA_PROMOTION_ENABLED: "1" })).toBe(false);
    expect(isMediaPromotionEnabled({ VITE_MEDIA_PROMOTION_ENABLED: "true" })).toBe(true);
  });

  it("never calls the function when disabled", async () => {
    const res = await promoteMediaSubmission(DRAFT);
    expect(res.ok).toBe(false);
    expect(invoke).not.toHaveBeenCalled();
  });
});

describe("staged candidate preselection", () => {
  it("accepts the governed staging layout only", () => {
    expect(isStagedPromotionCandidate(staged)).toBe(true);
    expect(isStagedPromotionCandidate({ ...staged, bucket_id: undefined })).toBe(true);
    for (const bad of [
      null,
      {},
      { ...staged, storage_path: "products/x/submissions/../../a.jpg" },
      { ...staged, storage_path: "other/path.jpg" },
      { ...staged, product_id: "not-a-uuid" },
      { ...staged, file_url: "https://x.supabase.co/storage/v1/object/public/product-media/a.jpg" },
      { ...staged, bucket_id: "product-media" },
    ]) {
      expect(isStagedPromotionCandidate(bad as Record<string, unknown> | null)).toBe(false);
    }
  });
});

describe("staged candidate hardening", () => {
  it("refuses a staged folder that is another product's id", () => {
    const OTHER = "33333333-3333-4333-8333-333333333333";
    expect(
      isStagedPromotionCandidate({
        ...staged,
        storage_path: `products/${OTHER}/submissions/a.jpg`,
      }),
    ).toBe(false);
    expect(
      isStagedPromotionCandidate({
        ...staged,
        product_id: PRODUCT.toUpperCase(),
      }),
    ).toBe(true);
  });

  it("accepts a SKU staged folder, which Core allows and both uploaders write", () => {
    const sku = { ...staged, storage_path: "products/BKL-PYR-001/submissions/photo.jpg" };
    expect(isStagedPromotionCandidate(sku)).toBe(true);
    expect(isStagedPromotionCandidate({ ...sku, storagePath: sku.storage_path })).toBe(true);
    expect(
      isStagedPromotionCandidate({
        ...staged,
        storage_path: `products/${PRODUCT}/submissions/a.jpg`,
      }),
    ).toBe(true);
  });

  it("refuses control characters and padding on either raw path spelling", () => {
    for (const suffix of ["\n", "\t", " ", "\r"]) {
      const dirty = `${staged.storage_path}${suffix}`;
      expect(isStagedPromotionCandidate({ ...staged, storage_path: dirty })).toBe(false);
      expect(isStagedPromotionCandidate({ ...staged, storagePath: dirty })).toBe(false);
      expect(
        isStagedPromotionCandidate({
          ...staged,
          storage_path: staged.storage_path,
          storagePath: dirty,
        }),
      ).toBe(false);
    }
    expect(isStagedPromotionCandidate({ ...staged, storage_path: ` ${staged.storage_path}` })).toBe(
      false,
    );
  });

  it("compares path spellings case-sensitively but bucket names case-insensitively", () => {
    expect(
      isStagedPromotionCandidate({
        ...staged,
        storage_path: `products/${PRODUCT}/submissions/photo.jpg`,
        storagePath: `products/${PRODUCT}/submissions/PHOTO.jpg`,
      }),
    ).toBe(false);
    expect(isStagedPromotionCandidate({ ...staged, bucket_id: "PRODUCT-MEDIA-STAGING" })).toBe(
      true,
    );
    expect(
      isStagedPromotionCandidate({
        ...staged,
        bucket_id: "product-media-staging",
        storage_bucket: "Product-Media-Staging",
      }),
    ).toBe(true);
  });

  it("refuses conflicting spellings of the same field", () => {
    expect(
      isStagedPromotionCandidate({
        ...staged,
        storagePath: `products/${PRODUCT}/submissions/other.jpg`,
      }),
    ).toBe(false);
    expect(isStagedPromotionCandidate({ ...staged, storagePath: staged.storage_path })).toBe(true);
    expect(isStagedPromotionCandidate({ ...staged, storage_bucket: "product-media" })).toBe(false);
    expect(isStagedPromotionCandidate({ ...staged, storage_bucket: "product-media-staging" })).toBe(
      true,
    );
    expect(isStagedPromotionCandidate({ ...staged, fileUrl: "https://x/y.jpg" })).toBe(false);
  });

  it("refuses dot segments and control characters in the staged path", () => {
    for (const path of [
      `products/${PRODUCT}/submissions/.`,
      `products/${PRODUCT}/submissions/..`,
      `products/${PRODUCT}/submissions/a\nb.jpg`,
      `products/${PRODUCT}/submissions/a\u0000.jpg`,
      `products/${PRODUCT}/submissions/a\\b.jpg`,
      `products/${PRODUCT}/submissions/a/b.jpg`,
    ]) {
      expect(isStagedPromotionCandidate({ ...staged, storage_path: path })).toBe(false);
    }
  });

  it("refuses non-string and non-object payload fields", () => {
    expect(isStagedPromotionCandidate({ ...staged, storage_path: 42 })).toBe(false);
    expect(isStagedPromotionCandidate({ ...staged, product_id: ["x"] })).toBe(false);
    expect(isStagedPromotionCandidate(undefined)).toBe(false);
  });
});

describe("success body must be self-consistent", () => {
  it("rejects ok:true that also carries an error", () => {
    for (const error of ["origin_not_allowed", "x", 1, true, {}]) {
      expect(interpretPromotionBody({ ok: true, error }, DRAFT).ok).toBe(false);
    }
    expect(interpretPromotionBody({ ok: true, error: null }, DRAFT).ok).toBe(true);
  });

  it("rejects a success body that names a different or malformed draft", () => {
    const OTHER = "44444444-4444-4444-8444-444444444444";
    expect(interpretPromotionBody({ ok: true, draft_id: OTHER }, DRAFT).ok).toBe(false);
    expect(interpretPromotionBody({ ok: true, draft_id: "nope" }, DRAFT).ok).toBe(false);
    expect(interpretPromotionBody({ ok: true, draft_id: 7 }, DRAFT).ok).toBe(false);
    expect(interpretPromotionBody({ ok: true, draft_id: null }, DRAFT).ok).toBe(false);
    expect(interpretPromotionBody({ ok: true, draft_id: DRAFT }, DRAFT).ok).toBe(true);
    expect(interpretPromotionBody({ ok: true, draft_id: DRAFT.toUpperCase() }, DRAFT).ok).toBe(
      true,
    );
  });

  it("rejects a non-boolean already_approved flag", () => {
    for (const flag of ["true", 1, null, {}]) {
      expect(interpretPromotionBody({ ok: true, already_approved: flag }, DRAFT).ok).toBe(false);
    }
    expect(interpretPromotionBody({ ok: true, already_approved: false }, DRAFT).ok).toBe(true);
  });

  it("rejects an unsafe promoted object path", () => {
    for (const path of [
      "",
      " ",
      ` ${PROMOTED}`,
      "/etc/passwd",
      `../${PROMOTED}`,
      `products/${PRODUCT}/../promoted/${DRAFT}.jpg`,
      `products//promoted/${DRAFT}.jpg`,
      "https://evil.example/a.jpg",
      `products/${PRODUCT}\\promoted/${DRAFT}.jpg`,
      `products/${PRODUCT}/promoted/${DRAFT}.jpg\n`,
      42,
      null,
      {},
    ]) {
      expect(interpretPromotionBody({ ok: true, promoted_path: path }, DRAFT).ok).toBe(false);
    }
    expect(interpretPromotionBody({ ok: true, promoted_path: PROMOTED }, DRAFT).ok).toBe(true);
  });

  it("accepts a promoted path only in Core's layout for the requested draft", () => {
    const OTHER = "99999999-9999-4999-8999-999999999999";
    const bad = [
      `products/${PRODUCT}/promoted/${OTHER}.jpg`, // another draft's object (stale or crossed response)
      `products/${PRODUCT}/submissions/photo.jpg`, // still in private staging
      `products/${PRODUCT}/promoted/${DRAFT}.exe`, // extension Core never promotes
      `products/${PRODUCT}/promoted/${DRAFT}`, // no extension
      `products/not-a-uuid/promoted/${DRAFT}.jpg`,
      `other/${PRODUCT}/promoted/${DRAFT}.jpg`,
      "p",
    ];
    for (const path of bad) {
      expect(interpretPromotionBody({ ok: true, promoted_path: path }, DRAFT).ok).toBe(false);
    }
    expect(
      interpretPromotionBody(
        { ok: true, promoted_path: `products/${PRODUCT}/promoted/${DRAFT.toUpperCase()}.JPG` },
        DRAFT,
      ).ok,
    ).toBe(true);
    for (const ext of ["jpeg", "png", "webp", "gif", "avif", "mp4", "webm", "pdf"]) {
      const body = { ok: true, promoted_path: `products/${PRODUCT}/promoted/${DRAFT}.${ext}` };
      expect(interpretPromotionBody(body, DRAFT).ok).toBe(true);
    }
  });

  it("validates per-attempt paths and rejects crossed or malformed paths", () => {
    const claim = "12345678-1234-4234-8234-123456789012";
    const path = `products/${PRODUCT}/promoted/${DRAFT}/${claim}.jpg`;
    expect(interpretPromotionBody({ ok: true, promoted_path: path }, DRAFT).ok).toBe(true);
    for (const invalid of [
      `products/${PRODUCT}/promoted/${claim}/${claim}.jpg`,
      `products/${PRODUCT}/promoted/${DRAFT}/../${claim}.jpg`,
      `products/${PRODUCT}/promoted/${DRAFT}/${claim}.exe`,
      `products/${PRODUCT}/promoted/${DRAFT}/bad%2Ftoken.jpg`,
      `products/${PRODUCT}/promoted/${DRAFT}/${"a".repeat(129)}.jpg`,
      `products/${PRODUCT}/promoted/${DRAFT}/${"a.".repeat(20000)}invalid`,
      `products/${PRODUCT}/promoted/${DRAFT}/.jpg`,
      `products/${PRODUCT}/promoted/${DRAFT}/${claim}.extra.jpg`,
      `products/${PRODUCT}/promoted/${DRAFT}/${claim}/extra.jpg`,
    ]) {
      expect(interpretPromotionBody({ ok: true, promoted_path: invalid }, DRAFT).ok).toBe(false);
    }
  });

  it("explains each new Core v1 refusal without claiming success", () => {
    const cases = {
      claim_outcome_unknown: /Do not retry/,
      copy_start_unconfirmed: /Do not retry/,
      promotion_origin_not_configured: /administrator/,
      draft_id_required: /identifier is missing/,
    };
    for (const [error, message] of Object.entries(cases)) {
      const result = interpretPromotionBody({ error }, DRAFT);
      expect(result.ok).toBe(false);
      expect(result.message).toMatch(message);
    }
  });

  it("accepts the success bodies Core actually returns", () => {
    expect(interpretPromotionBody({ ok: true, already_approved: true }, DRAFT).ok).toBe(true);
    expect(
      interpretPromotionBody({ ok: true, promoted_path: PROMOTED, approval: { id: "x" } }, DRAFT)
        .ok,
    ).toBe(true);
    expect(
      interpretPromotionBody({ ok: true, promoted_path: PROMOTED, reconciled: true }, DRAFT).ok,
    ).toBe(true);
    expect(interpretPromotionBody({ ok: true, reconciled: "yes" }, DRAFT).ok).toBe(false);
  });

  it("keeps the message generic and never echoes response-supplied text", () => {
    const hostile = "attacker-controlled-text";
    const out = interpretPromotionBody({ ok: true, error: "boom", detail: hostile }, DRAFT);
    expect(out).toEqual({
      ok: false,
      message: "Promotion could not be confirmed. Refresh submissions before retrying.",
    });
    expect(out.message).not.toContain(hostile);
  });
});

describe("response interpretation", () => {
  it("treats only an explicit ok:true as success", () => {
    expect(interpretPromotionBody({ ok: true })).toEqual({ ok: true, message: "Approved" });
    expect(interpretPromotionBody({ ok: true, already_approved: true }).ok).toBe(true);
    expect(interpretPromotionBody({ ok: "true" }).ok).toBe(false);
    expect(interpretPromotionBody(null).ok).toBe(false);
    expect(interpretPromotionBody([]).ok).toBe(false);
  });

  it("explains an unauthorised Studio origin without suggesting a retry", () => {
    const out = interpretPromotionBody({ error: "origin_not_allowed" });
    expect(out.ok).toBe(false);
    expect(out.message).toMatch(/administrator/);
  });

  it("never resolves a response-supplied inherited property name to a message", () => {
    for (const code of ["constructor", "__proto__", "toString", "hasOwnProperty"]) {
      const out = interpretPromotionBody({ error: code });
      expect(out.ok).toBe(false);
      expect(out.message).toMatch(/could not be confirmed/);
    }
  });

  it("never reports success for an unknown outcome and tells the reviewer not to retry blindly", () => {
    const unknown = interpretPromotionBody({ error: "approval_outcome_unknown" });
    expect(unknown.ok).toBe(false);
    expect(unknown.message).toMatch(/check the draft's status/);
    for (const code of [
      "approval_failed_cleanup_pending",
      "copy_failed_cleanup_incomplete",
      "cleanup_pending_operator_review",
    ]) {
      expect(interpretPromotionBody({ error: code }).message).toMatch(/operator/);
    }
  });
});

describe("with promotion enabled", () => {
  beforeEach(() => vi.stubEnv("VITE_MEDIA_PROMOTION_ENABLED", "true"));

  it("unblocks only governed staged drafts, never signed or foreign URLs", () => {
    expect(isMediaDraftApprovalUiBlocked("media", staged)).toBe(false);
    expect(
      isMediaDraftApprovalUiBlocked("media", {
        file_url:
          "https://x.supabase.co/storage/v1/object/sign/product-media-staging/a.jpg?token=t",
      }),
    ).toBe(true);
    expect(
      isMediaDraftApprovalUiBlocked("media", { ...staged, storage_path: "products/x/other/a.jpg" }),
    ).toBe(true);
  });

  it("routes a staged draft through the function and never the plain approval RPC", async () => {
    invoke.mockResolvedValue({ data: { ok: true, promoted_path: PROMOTED }, error: null });
    const res = await approveMediaSubmission(DRAFT, staged);
    expect(res).toEqual({ ok: true, message: "Approved" });
    expect(invoke).toHaveBeenCalledWith("catalogue-media-promote", { body: { draft_id: DRAFT } });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("keeps the plain approval RPC for non-staged media", async () => {
    rpc.mockResolvedValue({ error: { message: "denied" } });
    expect(await approveMediaSubmission(DRAFT, { product_id: PRODUCT })).toEqual({
      ok: false,
      message: "denied",
    });
    expect(invoke).not.toHaveBeenCalled();
  });

  it("maps HTTP errors by their JSON body", async () => {
    invoke.mockResolvedValue({
      data: null,
      error: { context: { json: async () => ({ error: "promotion_in_progress" }) } },
    });
    expect(await promoteMediaSubmission(DRAFT)).toMatchObject({
      ok: false,
      message: expect.stringMatching(/in progress/),
    });
  });

  it("never confirms promotion from a failed HTTP response carrying a success body", async () => {
    invoke.mockResolvedValue({
      data: { ok: true },
      error: { context: { json: async () => ({ ok: true, already_approved: true }) } },
    });
    expect(await approveMediaSubmission(DRAFT, staged)).toMatchObject({
      ok: false,
      message: expect.stringMatching(/Refresh submissions/),
    });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("treats a 202 unknown outcome and an unreadable error body as failures", async () => {
    invoke.mockResolvedValue({ data: { error: "approval_outcome_unknown" }, error: null });
    expect((await promoteMediaSubmission(DRAFT)).ok).toBe(false);
    invoke.mockResolvedValue({
      data: null,
      error: { context: { json: async () => Promise.reject(new Error("x")) } },
    });
    expect((await promoteMediaSubmission(DRAFT)).ok).toBe(false);
    invoke.mockRejectedValue(new Error("network"));
    expect(await promoteMediaSubmission(DRAFT)).toMatchObject({
      ok: false,
      message: expect.stringMatching(/Refresh submissions/),
    });
  });

  it("rejects a malformed draft id before any network call", async () => {
    expect((await promoteMediaSubmission("nope")).ok).toBe(false);
    expect(invoke).not.toHaveBeenCalled();
  });
  it("joins a pending promotion of the same draft instead of sending a second request", async () => {
    let release: (v: unknown) => void = () => {};
    invoke.mockImplementation(
      () =>
        new Promise((resolve) => {
          release = resolve;
        }),
    );
    const first = promoteMediaSubmission(DRAFT);
    const second = promoteMediaSubmission(DRAFT.toUpperCase());
    expect(invoke).toHaveBeenCalledTimes(1);
    release({ data: { ok: true, draft_id: DRAFT }, error: null });
    expect(await first).toEqual({ ok: true, message: "Approved" });
    expect(await second).toEqual({ ok: true, message: "Approved" });
    expect(invoke).toHaveBeenCalledTimes(1);
  });

  it("allows a fresh request once the previous one has settled, including after a failure", async () => {
    invoke.mockRejectedValueOnce(new Error("network"));
    expect((await promoteMediaSubmission(DRAFT)).ok).toBe(false);
    invoke.mockResolvedValueOnce({ data: { ok: true }, error: null });
    expect((await promoteMediaSubmission(DRAFT)).ok).toBe(true);
    expect(invoke).toHaveBeenCalledTimes(2);
  });

  it("never lets one draft's late response decide another draft's outcome", async () => {
    const OTHER = "55555555-5555-4555-8555-555555555555";
    const resolvers = new Map<string, (v: unknown) => void>();
    invoke.mockImplementation(
      (_fn: string, opts: { body: { draft_id: string } }) =>
        new Promise((resolve) => {
          resolvers.set(opts.body.draft_id, resolve);
        }),
    );
    const a = promoteMediaSubmission(DRAFT);
    const b = promoteMediaSubmission(OTHER);
    expect(invoke).toHaveBeenCalledTimes(2);
    // Resolve out of order: B first (failure), then A (success).
    resolvers.get(OTHER)?.({ data: { error: "provenance_refused" }, error: null });
    resolvers.get(DRAFT)?.({ data: { ok: true, draft_id: DRAFT }, error: null });
    expect((await a).ok).toBe(true);
    expect((await b).ok).toBe(false);
  });

  it("rejects a response that was meant for a different draft even if it says ok", async () => {
    const OTHER = "55555555-5555-4555-8555-555555555555";
    invoke.mockResolvedValue({ data: { ok: true, draft_id: OTHER }, error: null });
    expect(await promoteMediaSubmission(DRAFT)).toMatchObject({
      ok: false,
      message: expect.stringMatching(/Refresh submissions/),
    });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("stays fully disabled and makes no call when the flag is not exactly true", async () => {
    vi.stubEnv("VITE_MEDIA_PROMOTION_ENABLED", "false");
    expect((await promoteMediaSubmission(DRAFT)).ok).toBe(false);
    vi.stubEnv("VITE_MEDIA_PROMOTION_ENABLED", "");
    expect((await promoteMediaSubmission(DRAFT)).ok).toBe(false);
    expect(invoke).not.toHaveBeenCalled();
  });
});
