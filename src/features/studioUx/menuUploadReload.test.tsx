import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { saveUploadProgress } from "@/features/category1Import/uploadProgress";
import Category1ImportStaging from "@/pages/Category1ImportStaging";

vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
const h = vi.hoisted(() => ({ check: vi.fn() }));
vi.mock("@/features/category1Import/duplicateDetection", () => ({
  detectExistingProductDuplicates: h.check,
}));

const staged = [
  {
    row: { rowIndex: 2, product_name: "Pista Roll", category: "Arabic Sweets" },
    raw: {},
    columnMappings: [],
    issues: [],
    duplicates: [],
    canSubmit: true,
  },
] as never;

describe("menu upload after a reload", () => {
  beforeEach(() => {
    sessionStorage.clear();
  });

  it("shows the file again and re-checks what already reached approval", async () => {
    saveUploadProgress(
      { format: "csv", fileName: "menu.csv", sourceDocument: "menu", rawRows: [], staged },
      staged,
      new Set(),
    );
    h.check.mockImplementation(async (rows) =>
      rows.map((r: object) => ({
        ...r,
        duplicates: [{ kind: "waiting_draft", matchedValue: "x" }],
      })),
    );
    const host = document.createElement("div");
    const root = createRoot(host);
    await act(async () => {
      root.render(
        <MemoryRouter>
          <Category1ImportStaging />
        </MemoryRouter>,
      );
    });
    expect(host.textContent).toContain("Pista Roll");
    expect(host.textContent).toContain("menu.csv");
    expect(host.textContent).toContain("Already there");
    expect(host.textContent).toContain("Send 0 for approval");
    act(() => {
      root.unmount();
    });
  });
});
