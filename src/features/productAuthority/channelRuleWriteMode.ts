import { hasPermission } from "@/shared/auth/centralPermissions";

export type ChannelRuleWriteMode = "draft" | "readonly";

/**
 * Whether to offer price and MOQ proposals. Core's submit permission is the whole test,
 * because it is what the draft tables' row security checks. A super admin holds it
 * without being a catalogue contributor, and contributors cannot read Product Master.
 * UI projection only: Core still authorizes every insert.
 */
export async function resolveChannelRuleWriteMode(
  permission: string,
  check: (permission: string) => Promise<boolean> = hasPermission,
): Promise<ChannelRuleWriteMode> {
  try {
    return (await check(permission)) ? "draft" : "readonly";
  } catch {
    return "readonly";
  }
}
