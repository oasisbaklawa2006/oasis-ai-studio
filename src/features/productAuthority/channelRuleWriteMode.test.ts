import { describe, expect, it, vi } from "vitest";
import { resolveChannelRuleWriteMode } from "./channelRuleWriteMode";

describe("resolveChannelRuleWriteMode", () => {
  it("offers drafts to whoever Core lets submit, contributor role or not", async () => {
    const hasPermission = vi.fn().mockResolvedValue(true);
    await expect(
      resolveChannelRuleWriteMode("catalogue.pricing.submit", hasPermission),
    ).resolves.toBe("draft");
    expect(hasPermission).toHaveBeenCalledWith("catalogue.pricing.submit");
  });

  it("stays read only when Core refuses", async () => {
    await expect(
      resolveChannelRuleWriteMode("catalogue.moq.submit", async () => false),
    ).resolves.toBe("readonly");
  });

  it("stays read only when the check fails", async () => {
    await expect(
      resolveChannelRuleWriteMode("catalogue.moq.submit", async () => {
        throw new Error("offline");
      }),
    ).resolves.toBe("readonly");
  });
});
