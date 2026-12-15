import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import type { Role } from "@/lib/permissions";
import {
  ALLOWED_MEDIA_MIME_TYPES,
  buildStagingMediaPath,
  IMAGE_MIME_TYPES,
  isPrivateStagingMediaPath,
  MAX_MEDIA_FILE_SIZE_BYTES,
  publicMediaUploadBlockReason,
  resolveCatalogueMediaWriteMode,
  sanitizeMediaFileName,
  shouldStageMediaUpload,
  uploadMediaFileToStorage,
  useCatalogueMediaWriteMode,
  VIDEO_MIME_TYPES,
  validateMediaFile,
} from "./mediaDraftBoundary";

// Only the mounted hook uses these mock RPCs. The pure resolver tests supply
// their own injected permission checks and remain independent of this mock.
const permissionRpcs = vi.hoisted(() => ({
  canWriteMasterDirectly: vi.fn(),
  isCatalogueContributor: vi.fn(),
  canSubmitDraft: vi.fn(),
}));

vi.mock("@/shared/auth/centralPermissions", () => permissionRpcs);

// A rejected public upload must not even open the Storage client: a future
// write-then-error regression must fail this test.
const publicStorage = vi.hoisted(() => {
  const upload = vi.fn();
  const getPublicUrl = vi.fn();
  const from = vi.fn(() => ({ upload, getPublicUrl }));
  return { from, upload, getPublicUrl };
});
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { storage: { from: publicStorage.from } },
}));

// Point 27, Phase 12: mirrors the server-side product-media bucket enforcement
// (Core migration 20260809210000_enforce_product_media_bucket_limits.sql) so a
// bad file is rejected client-side before any storage call is made.
describe("Core #484 public Storage upload protection", () => {
  it("stages uploads for both writable modes and rejects readonly", () => {
    expect(shouldStageMediaUpload("direct")).toBe(true);
    expect(shouldStageMediaUpload("draft")).toBe(true);
    expect(shouldStageMediaUpload("readonly")).toBe(false);
  });

  const reset = () => {
    publicStorage.from.mockClear();
    publicStorage.upload.mockReset();
    publicStorage.getPublicUrl.mockClear();
  };
  const raw = () => new File(["raw contents"], "source.jpg", { type: "image/jpeg" });

  it("refuses unapproved, draft, raw, missing and forged publication states", () => {
    for (const status of ["raw", "draft", "pending", "", "rejected", "Approved", "unknown"]) {
      expect(publicMediaUploadBlockReason(status)).toContain("Private staging");
    }
    // A UI-supplied approved string is not independent reviewer authority.
    expect(publicMediaUploadBlockReason("approved")).toContain("Private staging");
  });

  it("never opens a Storage client for the legacy public/raw layout", async () => {
    reset();
    const omitted = await uploadMediaFileToStorage("products/TEST/raw/old.jpg", raw());
    expect(omitted.data).toBeNull();
    expect(omitted.error?.message).toContain("Private staging");
    // Required-slot/hero uploads used to assert "approved" in the UI to bypass the guard.
    const claimedApproved = await uploadMediaFileToStorage(
      "products/TEST/raw/forged-hero.jpg",
      raw(),
      "approved",
    );
    expect(claimedApproved.data).toBeNull();
    expect(claimedApproved.error?.message).toContain("Private staging");
    expect(publicStorage.from).not.toHaveBeenCalled();
    expect(publicStorage.upload).not.toHaveBeenCalled();
    expect(publicStorage.getPublicUrl).not.toHaveBeenCalled();
  });

  it("refuses a caller-asserted approved status even at the private staging layout", async () => {
    reset();
    const result = await uploadMediaFileToStorage(
      "products/TEST/submissions/forged.jpg",
      raw(),
      "approved",
    );
    expect(result.data).toBeNull();
    expect(result.error?.message).toContain("Private staging");
    expect(publicStorage.from).not.toHaveBeenCalled();
  });

  it("refuses any path that is not exactly products/{id}/submissions/{file}", async () => {
    reset();
    for (const path of [
      "products/TEST/submissions/../../etc/x.jpg",
      "products/TEST/other/file.jpg",
      "products//submissions/file.jpg",
      "products/TEST/submissions/",
      "products/TEST/submissions/a/b.jpg",
      "products\\TEST\\submissions\\file.jpg",
      "other/TEST/submissions/file.jpg",
      "/products/TEST/submissions/file.jpg",
      "",
    ]) {
      const result = await uploadMediaFileToStorage(path, raw());
      expect(result.data, path).toBeNull();
      expect(result.error, path).not.toBeNull();
    }
    expect(publicStorage.from).not.toHaveBeenCalled();
    expect(publicStorage.upload).not.toHaveBeenCalled();
  });

  it("validates the file client-side before any Storage call", async () => {
    reset();
    const script = new File(["x"], "evil.js", { type: "application/javascript" });
    const bad = await uploadMediaFileToStorage("products/TEST/submissions/evil.js", script);
    expect(bad.data).toBeNull();
    expect(bad.error?.message).toMatch(/unsupported file type/i);
    const big = new File([new Uint8Array(MAX_MEDIA_FILE_SIZE_BYTES + 1)], "huge.mp4", {
      type: "video/mp4",
    });
    const tooBig = await uploadMediaFileToStorage("products/TEST/submissions/huge.mp4", big);
    expect(tooBig.error?.message).toMatch(/too large/i);
    expect(publicStorage.from).not.toHaveBeenCalled();
  });

  it("uploads a new object to the PRIVATE staging bucket only, never upserting", async () => {
    reset();
    publicStorage.upload.mockResolvedValueOnce({
      data: { path: "products/TEST/submissions/1-source.jpg" },
      error: null,
    });
    const file = raw();
    const result = await uploadMediaFileToStorage("products/TEST/submissions/1-source.jpg", file);
    expect(result.error).toBeNull();
    expect(result.data?.path).toBe("products/TEST/submissions/1-source.jpg");
    expect(publicStorage.from).toHaveBeenCalledTimes(1);
    expect(publicStorage.from).toHaveBeenCalledWith("product-media-staging");
    expect(publicStorage.upload).toHaveBeenCalledWith(
      "products/TEST/submissions/1-source.jpg",
      file,
      { upsert: false, contentType: "image/jpeg", cacheControl: "3600" },
    );
    // Private bytes must never be given a public URL.
    expect(publicStorage.getPublicUrl).not.toHaveBeenCalled();
  });

  it("surfaces a Storage/RLS rejection as an error and never reports success", async () => {
    reset();
    publicStorage.upload.mockResolvedValueOnce({
      data: null,
      error: { message: "new row violates row-level security policy" },
    });
    const result = await uploadMediaFileToStorage("products/TEST/submissions/denied.jpg", raw());
    expect(result.data).toBeNull();
    expect(result.error?.message).toMatch(/row-level security/i);
  });

  it("buildStagingMediaPath always satisfies the private staging layout", () => {
    for (const name of ["a.jpg", "weird name (1).png", "../../x.jpg", "naïve é.webp"]) {
      expect(isPrivateStagingMediaPath(buildStagingMediaPath("SKU-1", name))).toBe(true);
    }
    expect(isPrivateStagingMediaPath("products/SKU-1/raw/1-a.jpg")).toBe(false);
  });
});

describe("validateMediaFile", () => {
  it("accepts a file within the size limit and an allowed MIME type", () => {
    const file = new File(["x"], "photo.jpg", { type: "image/jpeg" });
    expect(validateMediaFile(file)).toBeNull();
  });

  it("rejects a file over the size limit", () => {
    const big = new File([new Uint8Array(MAX_MEDIA_FILE_SIZE_BYTES + 1)], "huge.mp4", {
      type: "video/mp4",
    });
    expect(validateMediaFile(big)).toMatch(/too large/i);
    expect(validateMediaFile(big)).toMatch(/50 MiB/i);
  });

  it("rejects a disallowed MIME type", () => {
    const file = new File(["x"], "script.js", { type: "application/javascript" });
    expect(validateMediaFile(file)).toMatch(/unsupported file type/i);
  });

  it("matches the server-side allowlist exactly", () => {
    expect(ALLOWED_MEDIA_MIME_TYPES).toEqual([
      "image/jpeg",
      "image/png",
      "image/webp",
      "image/gif",
      "image/avif",
      "video/mp4",
      "video/webm",
      "application/pdf",
    ]);
  });

  // CodeRabbit-flagged: an image-only input must not accept a video/PDF just because the
  // bucket as a whole permits it (accept="..." is a UI hint, not a validation boundary).
  it("rejects a video file when restricted to image MIME types", () => {
    const file = new File(["x"], "clip.mp4", { type: "video/mp4" });
    expect(validateMediaFile(file, IMAGE_MIME_TYPES)).toMatch(/unsupported file type/i);
  });

  it("rejects a PDF file when restricted to image MIME types", () => {
    const file = new File(["x"], "doc.pdf", { type: "application/pdf" });
    expect(validateMediaFile(file, IMAGE_MIME_TYPES)).toMatch(/unsupported file type/i);
  });

  it("rejects an image file when restricted to video MIME types", () => {
    const file = new File(["x"], "photo.jpg", { type: "image/jpeg" });
    expect(validateMediaFile(file, VIDEO_MIME_TYPES)).toMatch(/unsupported file type/i);
  });

  it("accepts a video file when restricted to video MIME types", () => {
    const file = new File(["x"], "clip.mp4", { type: "video/mp4" });
    expect(validateMediaFile(file, VIDEO_MIME_TYPES)).toBeNull();
  });

  // CodeRabbit-flagged: an empty/unrecognized file.type (e.g. an unusual browser, a renamed
  // file, or a spoofed extension the browser can't sniff) must not silently skip MIME
  // validation - fail closed, don't treat "unknown" as "allowed".
  it("rejects a file with an empty/unknown MIME type", () => {
    const file = new File(["x"], "mystery", { type: "" });
    expect(validateMediaFile(file, IMAGE_MIME_TYPES)).toMatch(/unsupported file type/i);
  });
});

describe("sanitizeMediaFileName", () => {
  it("strips path-traversal and unsafe characters from an uploaded file name", () => {
    expect(sanitizeMediaFileName("../../etc/passwd")).toBe(".._.._etc_passwd");
    expect(sanitizeMediaFileName("photo 1 (final).jpg")).toBe("photo_1__final_.jpg");
  });
});

describe("resolveCatalogueMediaWriteMode", () => {
  const permissions = () => ({
    canWriteMasterDirectly: vi.fn(async () => false),
    isCatalogueContributor: vi.fn(async () => false),
    canSubmitDraft: vi.fn(async () => false),
  });

  it("never grants direct media writes from a frontend owner role alone", async () => {
    const checks = permissions();
    expect(await resolveCatalogueMediaWriteMode(["owner"], checks)).toBe("readonly");
    expect(checks.canWriteMasterDirectly).toHaveBeenCalledTimes(1);
    expect(checks.isCatalogueContributor).toHaveBeenCalledTimes(1);
  });

  it("grants direct media writes only after the backend confirms its RLS authority", async () => {
    const checks = permissions();
    checks.canWriteMasterDirectly.mockResolvedValueOnce(true);
    expect(await resolveCatalogueMediaWriteMode(["product_manager"], checks)).toBe("direct");
    expect(checks.isCatalogueContributor).not.toHaveBeenCalled();
  });

  it("recognizes a server-confirmed super-admin when contextual roles lag", async () => {
    const checks = permissions();
    checks.canWriteMasterDirectly.mockResolvedValueOnce(true);
    expect(await resolveCatalogueMediaWriteMode([], checks)).toBe("direct");
    expect(checks.isCatalogueContributor).not.toHaveBeenCalled();
  });

  it("requires both contributor identity and permission for draft writes", async () => {
    const checks = permissions();
    checks.isCatalogueContributor.mockResolvedValueOnce(true);
    checks.canSubmitDraft.mockResolvedValueOnce(true);
    expect(await resolveCatalogueMediaWriteMode([], checks)).toBe("draft");
    expect(checks.canSubmitDraft).toHaveBeenCalledTimes(1);
    expect(checks.canSubmitDraft).toHaveBeenCalledWith(expect.any(String));
  });

  it("remains read-only for a non-contributor or denied submission", async () => {
    const first = permissions();
    expect(await resolveCatalogueMediaWriteMode([], first)).toBe("readonly");
    expect(first.canSubmitDraft).not.toHaveBeenCalled();

    const denied = permissions();
    denied.isCatalogueContributor.mockResolvedValueOnce(true);
    expect(await resolveCatalogueMediaWriteMode([], denied)).toBe("readonly");
  });

  it("fails closed for rejected permission RPC promises", async () => {
    const checks = permissions();
    checks.canWriteMasterDirectly.mockRejectedValueOnce(new Error("connection lost"));
    expect(await resolveCatalogueMediaWriteMode([], checks)).toBe("readonly");

    const checks2 = permissions();
    checks2.isCatalogueContributor.mockRejectedValueOnce(new Error("session expired"));
    expect(await resolveCatalogueMediaWriteMode([], checks2)).toBe("readonly");

    const checks3 = permissions();
    checks3.isCatalogueContributor.mockResolvedValueOnce(true);
    checks3.canSubmitDraft.mockRejectedValueOnce(new Error("permission unavailable"));
    expect(await resolveCatalogueMediaWriteMode([], checks3)).toBe("readonly");
  });
});

describe("useCatalogueMediaWriteMode stale-response guard", () => {
  it("does not restore a former user's edit permission after roles change", async () => {
    permissionRpcs.canWriteMasterDirectly.mockReset();
    permissionRpcs.isCatalogueContributor.mockReset();
    permissionRpcs.canSubmitDraft.mockReset();

    let settleFormerPermission: (allowed: boolean) => void = () => {
      throw new Error("Previous request was never started");
    };
    const pendingFormerPermission = new Promise<boolean>((resolve) => {
      settleFormerPermission = resolve;
    });
    permissionRpcs.canWriteMasterDirectly
      .mockImplementationOnce(() => pendingFormerPermission)
      .mockResolvedValueOnce(false);
    permissionRpcs.isCatalogueContributor.mockResolvedValue(false);

    const formerRoles: Role[] = ["catalogue_manager"];
    const currentRoles: Role[] = ["sales"];
    const container = document.createElement("div");
    const root = createRoot(container);
    const observed: string[] = [];

    function Probe({ roles }: { roles: Role[] }) {
      const { writeMode, canMutate } = useCatalogueMediaWriteMode(roles);
      observed.push(writeMode);
      return createElement("span", {}, `${writeMode}:${canMutate}`);
    }

    try {
      await act(async () => {
        root.render(createElement(Probe, { roles: formerRoles }));
      });
      expect(container.textContent).toBe("readonly:false");

      // The old direct-permission RPC is still unresolved during the switch.
      await act(async () => {
        root.render(createElement(Probe, { roles: currentRoles }));
      });
      expect(permissionRpcs.canWriteMasterDirectly).toHaveBeenCalledTimes(2);
      expect(container.textContent).toBe("readonly:false");

      await act(async () => {
        settleFormerPermission(true);
        await Promise.resolve();
      });
      expect(container.textContent).toBe("readonly:false");
      expect(observed).not.toContain("direct");
      expect(permissionRpcs.canSubmitDraft).not.toHaveBeenCalled();
    } finally {
      await act(async () => {
        root.unmount();
      });
    }
  });
});
