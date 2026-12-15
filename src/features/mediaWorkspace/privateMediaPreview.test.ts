import { beforeEach, describe, expect, it, vi } from "vitest";
import { createPrivateMediaPreview, PRIVATE_PREVIEW_TTL_SECONDS } from "./privateMediaPreview";

const h = vi.hoisted(() => ({
  rpc: vi.fn(),
  from: vi.fn(),
  createSignedUrl: vi.fn(),
  getPublicUrl: vi.fn(),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { rpc: h.rpc, storage: { from: h.from } },
}));

const PRODUCT = "c0ffee00-2222-4222-8222-fedcbafedcba";
const DRAFT = "a1b2c3d4-1111-4111-8111-abcdefabcdef";
const PATH = `products/${PRODUCT}/submissions/photo.jpg`;
const payload = { product_id: PRODUCT, storage_path: PATH, file_url: null };
const plan = { product_id: PRODUCT, staging_path: PATH };
const signedUrl = "https://example.supabase.co/storage/v1/object/sign/product-media-staging/photo";

beforeEach(() => {
  vi.resetAllMocks();
  h.rpc.mockResolvedValue({ data: plan, error: null });
  h.from.mockReturnValue({ createSignedUrl: h.createSignedUrl, getPublicUrl: h.getPublicUrl });
  h.createSignedUrl.mockResolvedValue({ data: { signedUrl }, error: null });
});

describe("private reviewer preview", () => {
  it("requires Core preflight and signs only the verified private object for one minute", async () => {
    await expect(createPrivateMediaPreview(DRAFT, payload)).resolves.toBe(signedUrl);
    expect(h.rpc).toHaveBeenCalledWith("catalogue_media_promotion_preflight_v1", {
      p_draft_id: DRAFT,
    });
    expect(h.from).toHaveBeenCalledExactlyOnceWith("product-media-staging");
    expect(h.createSignedUrl).toHaveBeenCalledExactlyOnceWith(PATH, PRIVATE_PREVIEW_TTL_SECONDS);
    expect(PRIVATE_PREVIEW_TTL_SECONDS).toBe(60);
    expect(h.getPublicUrl).not.toHaveBeenCalled();
  });

  it.each([
    { ...payload, storage_path: "../photo.jpg" },
    { ...payload, file_url: "https://public.example/photo.jpg" },
    { ...payload, bucket_id: "product-media" },
  ])("never opens Storage for an invalid candidate", async (bad) => {
    await expect(createPrivateMediaPreview(DRAFT, bad)).rejects.toThrow(/not a valid/);
    expect(h.rpc).not.toHaveBeenCalled();
    expect(h.from).not.toHaveBeenCalled();
  });

  it.each([
    { data: null, error: { message: "Reviewer required" } },
    { data: { ...plan, product_id: DRAFT }, error: null },
    { data: { ...plan, staging_path: PATH + ".other" }, error: null },
  ])("rejects unverified Core provenance without signing", async (result) => {
    h.rpc.mockResolvedValue(result);
    await expect(createPrivateMediaPreview(DRAFT, payload)).rejects.toThrow(/could not verify/);
    expect(h.from).not.toHaveBeenCalled();
  });

  it("fails closed without disclosing a signed URL on Storage rejection", async () => {
    h.createSignedUrl.mockResolvedValue({ data: null, error: { message: signedUrl } });
    await expect(createPrivateMediaPreview(DRAFT, payload)).rejects.toThrow(/preview unavailable/);
    expect(h.getPublicUrl).not.toHaveBeenCalled();
  });
});
