import { expect, it, vi } from "vitest";
import { fetchDraftVisibility } from "./fetchDraftVisibility";

vi.mock("@/integrations/supabase/client", () => {
  const failed = Promise.resolve({ data: null, error: { message: "upstream failure" } });
  const query: unknown = new Proxy(() => {}, {
    get: (_t, key) => (key === "then" ? failed.then.bind(failed) : () => query),
  });
  return { supabase: { from: () => query, rpc: () => query } };
});

it("explains a failed draft read in plain words", async () => {
  const { error } = await fetchDraftVisibility();
  expect(error).toBe("Drafts could not be loaded. The server did not complete this. Try again.");
});
