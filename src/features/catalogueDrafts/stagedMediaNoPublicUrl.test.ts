import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const here = dirname(fileURLToPath(import.meta.url));
const read = (rel: string) => readFileSync(join(here, rel), "utf8");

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
    const source = read("../../components/ProductMediaUploader.tsx");
    const body = draftBranch(source, "const uploadFileDraft = async", "const uploadToSlot = async");
    expect(body).toContain("buildStagingMediaPath(");
    expect(body).not.toContain("getMediaPublicUrl(");
    expect(body).toMatch(/fileUrl:\s*null/);
    expect(body).toContain("storagePath: path");
  });

  it("Media page draft branch submits storagePath with a null fileUrl", () => {
    const source = read("../../pages/Media.tsx");
    const body = draftBranch(source, 'if (writeMode === "draft") {', "let uploaded = 0;");
    expect(body).toContain("buildStagingMediaPath(");
    expect(body).not.toContain("getMediaPublicUrl(");
    expect(body).toMatch(/fileUrl:\s*null/);
    expect(body).toContain("storagePath: path");
  });
});
