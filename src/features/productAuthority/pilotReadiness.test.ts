import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PilotInfraReport } from "./infraProbe";
import { evaluatePilotSku } from "./pilotReadiness";

const mocks = vi.hoisted(() => ({ product: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: mocks.product }) }) }),
  },
}));

const rpc = { status: "pass" };
const infra = {
  generateOasisSku: rpc,
  searchProductsWithAliases: rpc,
  mediaBucket: rpc,
  approveProductDraftRpc: rpc,
  rejectProductDraftRpc: rpc,
} as unknown as PilotInfraReport;

// The rows have no id, so readiness skips the media and alias lookups.
async function evaluate(row: Record<string, unknown>) {
  mocks.product.mockResolvedValue({ data: { sku: "OAS-AS-BKL-0024", ...row }, error: null });
  return evaluatePilotSku("OAS-AS-BKL-0024", infra);
}

describe("pilot packaging weight", () => {
  beforeEach(() => mocks.product.mockReset());

  it("falls back to the legacy weight when grams_per_piece is zero", async () => {
    const result = await evaluate({ grams_per_piece: 0, weight_per_pc_grams: 25, pcs_per_kg: 40 });
    expect(result.gramsPerPiece).toBe(25);
    expect(result.packaging).toBe("pass");
  });
  it("prefers a positive grams_per_piece", async () => {
    const result = await evaluate({ grams_per_piece: 30, weight_per_pc_grams: 25, pcs_per_kg: 33 });
    expect(result.gramsPerPiece).toBe(30);
  });
});
