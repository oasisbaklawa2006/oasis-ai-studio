import { expect, it, vi } from "vitest";
import { fetchInboundMessages } from "./fetchInboundMessages";

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => ({
      select: () => ({
        order: () => ({
          limit: async () => ({ data: null, error: { message: "TypeError: Failed to fetch" } }),
        }),
      }),
    }),
  },
}));

it("shows no made-up customer messages when the live inbox cannot be read", async () => {
  const feed = await fetchInboundMessages();
  expect(feed.messages).toEqual([]);
  expect(feed.banner).toBe("Messages could not be loaded. Check your connection and try again.");
});
