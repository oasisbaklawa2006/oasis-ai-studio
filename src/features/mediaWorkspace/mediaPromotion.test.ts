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

const DRAFT = "11111111-1111-4111-8111-111111111111";
const PRODUCT = "22222222-2222-4222-8222-222222222222";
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
    invoke.mockResolvedValue({ data: { ok: true, promoted_path: "p" }, error: null });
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
});
