import { beforeEach, describe, expect, it } from "vitest";
import { clearUploadProgress, loadUploadProgress, saveUploadProgress } from "./uploadProgress";

const parsed = {
  format: "csv" as const,
  fileName: "menu.csv",
  sourceDocument: "menu",
  rawRows: [{ a: "b" }],
  staged: [],
};

describe("menu upload progress", () => {
  beforeEach(() => {
    sessionStorage.clear();
  });

  it("comes back after a reload with the rows already sent", () => {
    saveUploadProgress(parsed, [], new Set([2, 3]));
    expect(loadUploadProgress()).toEqual({
      parsed: { ...parsed, rawRows: [] },
      staged: [],
      sent: [2, 3],
    });
  });

  it("is gone once cleared, and ignores a damaged copy", () => {
    saveUploadProgress(parsed, [], new Set());
    clearUploadProgress();
    expect(loadUploadProgress()).toBeNull();
    sessionStorage.setItem("studio.menuUpload", "{not json");
    expect(loadUploadProgress()).toBeNull();
  });
});
