import { afterEach, expect, it, vi } from "vitest";
import { requestPhotoCleanUp } from "./photoCleanUpClient";

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      getSession: () => Promise.resolve({ data: { session: { access_token: "t" } }, error: null }),
    },
  },
}));

const photo = new File(["a"], "tray.jpg", { type: "image/jpeg" });
const answer = (providerStatus?: number) => {
  vi.stubGlobal("fetch", () =>
    Promise.resolve(new Response(JSON.stringify({ providerStatus }), { status: 502 })),
  );
  return requestPhotoCleanUp(photo, "p1", ["lighting_balance"]);
};

afterEach(() => {
  vi.unstubAllGlobals();
});

it("says that the Google account has no quota or billing when the model refuses for that", async () => {
  await expect(answer(429)).resolves.toEqual({
    ok: false,
    reason:
      "Google refused: the AI account has no quota or billing for this model (error 429). You can still upload the original.",
  });
});

it("names Google's error number for other refusals", async () => {
  await expect(answer(400)).resolves.toEqual({
    ok: false,
    reason:
      "Google's image service refused the photo (error 400). You can still upload the original.",
  });
});

it("stays generic when no provider status came back", async () => {
  await expect(answer()).resolves.toEqual({
    ok: false,
    reason: "The photo could not be cleaned up. You can still upload the original.",
  });
});
