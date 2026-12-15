import { beforeEach, describe, expect, it, vi } from "vitest";
import { fetchFastCreatePhotoReceipts, uploadFastCreateHero } from "./uploadFastCreateHero";

const h = vi.hoisted(() => ({
  getUser: vi.fn(),
  rpc: vi.fn(),
  drafts: vi.fn(),
  products: vi.fn(),
  pending: vi.fn(),
  insert: vi.fn(),
  upload: vi.fn(),
  getPublicUrl: vi.fn(),
  storageFrom: vi.fn(),
  from: vi.fn(),
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: { getUser: h.getUser },
    rpc: h.rpc,
    from: h.from,
    storage: { from: h.storageFrom },
  },
}));

const ACTOR = "b0b00000-1111-4111-8111-abcdefabcdef";
const DRAFT = "a1b2c3d4-1111-4111-8111-abcdefabcdef";
const PRODUCT = "c0ffee00-2222-4222-8222-fedcbafedcba";
const MEDIA = "eeeeeeee-3333-4333-8333-abcdefabcdef";
const approved = {
  id: DRAFT,
  status: "approved",
  operation: "create",
  target_record_id: PRODUCT,
  submitted_by: ACTOR,
  payload: {
    fast_create_meta: { source: "fast_create" },
    identity: { product_name: "Test product" },
  },
};

const image = () => new File(["private bytes"], "photo.jpg", { type: "image/jpeg" });

beforeEach(() => {
  vi.resetAllMocks();
  h.getUser.mockResolvedValue({ data: { user: { id: ACTOR } }, error: null });
  h.rpc.mockResolvedValue({ data: true, error: null });
  h.drafts.mockResolvedValue({ data: [approved], error: null });
  h.products.mockResolvedValue({ data: { id: PRODUCT, is_active: true }, error: null });
  h.pending.mockResolvedValue({ data: [], error: null });
  h.insert.mockResolvedValue({ data: { id: MEDIA }, error: null });
  h.upload.mockImplementation(async (path: string) => ({ data: { path }, error: null }));
  h.storageFrom.mockReturnValue({ upload: h.upload, getPublicUrl: h.getPublicUrl });
  h.from.mockImplementation((table: string) => {
    const q = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      limit: table === "catalogue_product_drafts" ? h.drafts : h.pending,
      maybeSingle: h.products,
      insert: vi.fn().mockImplementation((row: unknown) => ({
        select: () => ({ single: () => h.insert(row) }),
      })),
    };
    return q;
  });
});

describe("Fast Create governed hero submission", () => {
  it("uploads only to private staging and submits a separate reviewed media draft", async () => {
    const file = image();
    await expect(uploadFastCreateHero(file, ACTOR, DRAFT, PRODUCT)).resolves.toEqual({
      draftId: MEDIA,
    });
    expect(h.storageFrom).toHaveBeenCalledExactlyOnceWith("product-media-staging");
    const path = h.upload.mock.calls[0][0];
    const segments = path.split("/");
    expect(segments).toHaveLength(4);
    expect(segments.slice(0, 3)).toEqual(["products", PRODUCT, "submissions"]);
    expect(segments[3]).toMatch(
      /^[0-9]{1,16}-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$/i,
    );
    expect(h.upload).toHaveBeenCalledWith(path, file, {
      upsert: false,
      contentType: "image/jpeg",
      cacheControl: "3600",
    });
    expect(h.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        submitted_by: ACTOR,
        status: "pending_approval",
        target_record_id: null,
        operation: "create",
        payload: expect.objectContaining({
          product_id: PRODUCT,
          storage_path: path,
          file_url: null,
          requested_hero: true,
          type: "hero_image",
          status: "raw",
        }),
      }),
    );
    expect(h.getPublicUrl).not.toHaveBeenCalled();
    expect(h.rpc).not.toHaveBeenCalledWith("approve_catalogue_media_submission", expect.anything());
  });

  it.each([
    { ...approved, status: "pending_approval" },
    { ...approved, status: "rejected" },
    { ...approved, target_record_id: null },
    { ...approved, target_record_id: "not-a-product" },
    { ...approved, submitted_by: PRODUCT },
    { ...approved, operation: "update" },
    { ...approved, payload: {} },
  ])("rejects an unverified product receipt before writing bytes", async (row) => {
    h.drafts.mockResolvedValue({ data: [row], error: null });
    await expect(uploadFastCreateHero(image(), ACTOR, DRAFT, PRODUCT)).rejects.toThrow(
      /matching approved product/,
    );
    expect(h.upload).not.toHaveBeenCalled();
    expect(h.insert).not.toHaveBeenCalled();
  });

  it("rejects an absent receipt without starting any write", async () => {
    h.drafts.mockResolvedValue({ data: [], error: null });
    await expect(uploadFastCreateHero(image(), ACTOR, DRAFT, PRODUCT)).rejects.toThrow(
      /matching approved product/,
    );
    expect(h.upload).not.toHaveBeenCalled();
    expect(h.insert).not.toHaveBeenCalled();
  });

  it("fails closed on a rejected authentication request", async () => {
    h.getUser.mockRejectedValue(new Error("network unavailable"));
    await expect(uploadFastCreateHero(image(), ACTOR, DRAFT, PRODUCT)).rejects.toThrow(
      /session expired/,
    );
    expect(h.upload).not.toHaveBeenCalled();
    expect(h.insert).not.toHaveBeenCalled();
  });

  it("fails closed when the authentication SDK throws synchronously", async () => {
    h.getUser.mockImplementation(() => {
      throw new Error("SDK unavailable");
    });
    await expect(uploadFastCreateHero(image(), ACTOR, DRAFT, PRODUCT)).rejects.toThrow(
      /session expired/,
    );
    expect(h.upload).not.toHaveBeenCalled();
    expect(h.insert).not.toHaveBeenCalled();
  });

  it("fails closed on an expired session response", async () => {
    h.getUser.mockResolvedValue({ data: { user: null }, error: { message: "expired" } });
    await expect(uploadFastCreateHero(image(), ACTOR, DRAFT, PRODUCT)).rejects.toThrow(
      /session expired/,
    );
    expect(h.upload).not.toHaveBeenCalled();
    expect(h.insert).not.toHaveBeenCalled();
  });

  it("rejects crossed target IDs and missing media permission", async () => {
    await expect(uploadFastCreateHero(image(), ACTOR, DRAFT, ACTOR)).rejects.toThrow(
      /matching approved product/,
    );
    h.rpc.mockResolvedValue({ data: false, error: null });
    await expect(uploadFastCreateHero(image(), ACTOR, DRAFT, PRODUCT)).rejects.toThrow(
      /permission is required/,
    );
    expect(h.upload).not.toHaveBeenCalled();
  });

  it("rejects unsupported MIME types before any request", async () => {
    const executable = new File(["script"], "unsafe.js", { type: "application/javascript" });
    await expect(uploadFastCreateHero(executable, ACTOR, DRAFT, PRODUCT)).rejects.toThrow(
      /unsupported file type/i,
    );
    expect(h.getUser).not.toHaveBeenCalled();
    expect(h.upload).not.toHaveBeenCalled();
  });

  it("rejects an already-pending hero before starting another upload", async () => {
    h.pending.mockResolvedValue({ data: [{ id: MEDIA }], error: null });
    await expect(uploadFastCreateHero(image(), ACTOR, DRAFT, PRODUCT)).rejects.toThrow(
      /already awaiting review/,
    );
    expect(h.upload).not.toHaveBeenCalled();
  });

  it("never submits against a changed account or target after the private upload", async () => {
    h.upload.mockImplementationOnce(async (path: string) => {
      h.getUser.mockResolvedValue({ data: { user: { id: PRODUCT } }, error: null });
      return { data: { path }, error: null };
    });
    await expect(uploadFastCreateHero(image(), ACTOR, DRAFT, PRODUCT)).rejects.toThrow(
      /Private bytes may exist/,
    );
    expect(h.insert).not.toHaveBeenCalled();
  });

  it("does not claim success or repeat an ambiguous submission", async () => {
    h.insert.mockResolvedValue({ data: null, error: { message: "connection lost" } });
    await expect(uploadFastCreateHero(image(), ACTOR, DRAFT, PRODUCT)).rejects.toThrow(
      /contact a reviewer before retrying/,
    );
    expect(h.upload).toHaveBeenCalledTimes(1);
    expect(h.insert).toHaveBeenCalledTimes(1);
    expect(h.getPublicUrl).not.toHaveBeenCalled();
  });

  it("returns pending receipts without allowing their target IDs to authorize upload", async () => {
    h.drafts.mockResolvedValue({
      data: [{ ...approved, status: "pending_approval" }],
      error: null,
    });
    await expect(fetchFastCreatePhotoReceipts(ACTOR, DRAFT)).resolves.toEqual([
      { id: DRAFT, status: "pending_approval", productId: null, productName: "Test product" },
    ]);
  });
});
