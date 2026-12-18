import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { submitCatalogueDraft } from "@/features/catalogueDrafts/draftService";
import {
  type BuilderFields,
  loadBuilderFields,
} from "@/features/productBuilder/builderPersistence";
import { ProductBuilderPanel } from "./ProductBuilderPanel";

vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);

vi.mock("sonner", () => ({ toast: { success: vi.fn(), info: vi.fn() } }));
vi.mock("@/features/catalogueDrafts/draftService", () => ({
  submitCatalogueDraft: vi.fn(),
}));
vi.mock("@/features/productBuilder/useContract", () => ({
  useProductBuilderContract: () => ({ state: "available", retry: vi.fn() }),
}));
vi.mock("@/features/productBuilder/contractClient", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/productBuilder/contractClient")>()),
  listActiveTaxonomy: vi.fn().mockResolvedValue({ ok: true, data: [] }),
}));
vi.mock("@/features/productBuilder/builderPersistence", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/productBuilder/builderPersistence")>()),
  loadBuilderFields: vi.fn(),
}));

type DraftResult = Awaited<ReturnType<typeof submitCatalogueDraft>>;

function deferred() {
  let resolve: (result: DraftResult) => void = () => {
    throw new Error("Deferred result was not initialized");
  };
  const promise = new Promise<DraftResult>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

const savedFields: BuilderFields = {
  usageScope: "sellable",
  orderMoqValue: "5",
  orderMoqUom: "kg",
  dispatchMinQty: "",
  dispatchMinUom: "",
  kgPerPrimaryPack: "",
  grossWeightPerPackKg: "1",
  grossCartonWeightKg: "",
  grossCartonOverridden: false,
  storageModes: ["ambient"],
  dietaryType: "vegetarian",
  cartonFitmentId: null,
  hamperBillingMode: "itemized_by_gst",
};

let root: Root;
let host: HTMLDivElement;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(loadBuilderFields).mockResolvedValue({ ok: true, data: savedFields });
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => {
    root.unmount();
  });
  host.remove();
});

async function render(productId: string) {
  await act(async () => {
    root.render(
      <ProductBuilderPanel
        productId={productId}
        familyKey="countable_bulk_sweets"
        canWriteMaster={false}
      />,
    );
  });
}

function saveButton() {
  const button = [...host.querySelectorAll("button")].find(
    (element) => element.textContent === "Save builder fields",
  );
  if (!button) throw new Error("Save button missing");
  return button;
}

function input(selector: string) {
  const element = host.querySelector<HTMLInputElement>(selector);
  if (!element) throw new Error("Input missing");
  return element;
}

async function change(selector: string, value: string) {
  await act(async () => {
    const element = input(selector);
    element.setRangeText(value, 0, element.value.length, "end");
    element.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

const MOQ = 'input[aria-label="Order MOQ quantity"]';
const GROSS = "#pb-gross-pack";

describe("Full Editor Product Builder submission ownership", () => {
  it.each([
    { ok: true, message: "A saved" },
    { ok: false, message: "A failed" },
  ])("ignores stale product A results ($ok) during product B submission", async (result) => {
    const first = deferred();
    const second = deferred();
    vi.mocked(submitCatalogueDraft)
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);

    await render("product-a");
    await change(MOQ, "10");
    await act(async () => {
      saveButton().click();
    });
    expect(saveButton().disabled).toBe(true);

    await render("product-b");
    await change(GROSS, "2");
    expect(saveButton().disabled).toBe(false);
    await act(async () => {
      saveButton().click();
    });
    expect(submitCatalogueDraft).toHaveBeenLastCalledWith(
      expect.objectContaining({
        targetRecordId: "product-b",
        payload: { product_builder: { gross_weight_per_pack_kg: 2 } },
      }),
    );

    await act(async () => {
      first.resolve(result);
    });
    expect(saveButton().disabled).toBe(true);
    expect(host.textContent).not.toContain("A failed");
    expect(toast.success).not.toHaveBeenCalled();

    await act(async () => {
      second.resolve({ ok: true, message: "B saved" });
    });
    expect(toast.success).toHaveBeenCalledTimes(1);
    expect(saveButton().disabled).toBe(true);
  });

  it("clears only unchanged submitted groups and preserves edits made in flight", async () => {
    const first = deferred();
    vi.mocked(submitCatalogueDraft)
      .mockReturnValueOnce(first.promise)
      .mockResolvedValueOnce({ ok: true, message: "Saved" });

    await render("product-a");
    await change(MOQ, "10");
    await change(GROSS, "2");
    await act(async () => {
      saveButton().click();
    });
    expect(submitCatalogueDraft).toHaveBeenLastCalledWith(
      expect.objectContaining({
        payload: {
          product_builder: {
            order_moq_value: 10,
            order_moq_uom: "kg",
            gross_weight_per_pack_kg: 2,
          },
        },
      }),
    );

    await change(GROSS, "3");
    await act(async () => {
      first.resolve({ ok: true, message: "Saved" });
    });
    expect(input(MOQ).value).toBe("10");
    expect(input(GROSS).value).toBe("3");
    expect(saveButton().disabled).toBe(false);

    await act(async () => {
      saveButton().click();
    });
    expect(submitCatalogueDraft).toHaveBeenLastCalledWith(
      expect.objectContaining({
        payload: { product_builder: { gross_weight_per_pack_kg: 3 } },
      }),
    );
    expect(saveButton().disabled).toBe(true);
  });

  it("keeps a newly touched group out of the previous submission reconciliation", async () => {
    const first = deferred();
    vi.mocked(submitCatalogueDraft)
      .mockReturnValueOnce(first.promise)
      .mockResolvedValueOnce({ ok: true, message: "Saved" });

    await render("product-a");
    await change(MOQ, "10");
    await act(async () => {
      saveButton().click();
    });
    await change(GROSS, "2");
    await act(async () => {
      first.resolve({ ok: true, message: "Saved" });
    });
    expect(saveButton().disabled).toBe(false);

    await act(async () => {
      saveButton().click();
    });
    expect(submitCatalogueDraft).toHaveBeenLastCalledWith(
      expect.objectContaining({
        payload: { product_builder: { gross_weight_per_pack_kg: 2 } },
      }),
    );
    expect(saveButton().disabled).toBe(true);
  });
});
