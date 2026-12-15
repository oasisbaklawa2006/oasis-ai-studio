import { describe, expect, it } from "vitest";
import uploaderSource from "../../components/ProductMediaUploader.tsx?raw";
import mediaPageSource from "../../pages/Media.tsx?raw";

// Bytes uploaded for a media draft live in the PRIVATE product-media-staging bucket.
// A public URL minted for them would be a dead, misleading reference (and a bearer-URL
// hazard if it ever resolved). Draft submissions must carry the staged storage path only.
describe("staged media drafts never reference a public URL", () => {
  const draftBranch = (source: string, startMarker: string, endMarker: string) => {
    const start = source.indexOf(startMarker);
    expect(start, `${startMarker} present`).toBeGreaterThan(-1);
    const end = source.indexOf(endMarker, start);
    expect(end, `${endMarker} present`).toBeGreaterThan(start);
    return source.slice(start, end);
  };

  it("ProductMediaUploader.uploadFileDraft submits storagePath with a null fileUrl", () => {
    const body = draftBranch(
      uploaderSource,
      "const uploadFileDraft = async",
      "const uploadToSlot = async",
    );
    expect(body).toContain("buildStagingMediaPath(");
    expect(body).not.toContain("getMediaPublicUrl(");
    expect(body).toMatch(/fileUrl:\s*null/);
    expect(body).toContain("storagePath: path");
  });

  it("Media page draft branch submits storagePath with a null fileUrl", () => {
    const body = draftBranch(
      mediaPageSource,
      "if (shouldStageMediaUpload(writeMode)) {",
      "let uploaded = 0;",
    );
    expect(body).toContain("buildStagingMediaPath(");
    expect(body).not.toContain("getMediaPublicUrl(");
    expect(body).toMatch(/fileUrl:\s*null/);
    expect(body).toContain("storagePath: path");
  });
});
