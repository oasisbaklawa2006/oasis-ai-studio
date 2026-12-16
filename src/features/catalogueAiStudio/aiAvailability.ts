/** Human-readable AI availability: permission + identity checklist, and HTTP error mapping. */

type AiChecklistItem = { id: string; label: string; done: boolean };

export type AiAvailability = {
  enabled: boolean;
  /** Tooltip / title text when disabled. */
  reason: string | null;
  checklist: AiChecklistItem[];
};

/** `permission`: true/false when known, null while loading or unverifiable. */
export function evaluateAiAvailability(input: {
  /** true/false when known, null while loading, "error" when the check itself failed. */
  permission: boolean | null | "error";
  identityComplete: boolean;
  missingIdentityLabels?: string[];
}): AiAvailability {
  const checklist: AiChecklistItem[] = [
    {
      id: "permission",
      label: "Your account has AI access (ai_studio.ai.use)",
      done: input.permission === true,
    },
    {
      id: "step1",
      label: "Step 1 — product name, family, type and category are filled in",
      done: input.identityComplete,
    },
  ];
  if (input.permission === false) {
    return {
      enabled: false,
      reason:
        "Your account does not have AI access yet. Ask a Studio admin to grant “AI use” on your profile.",
      checklist,
    };
  }
  if (!input.identityComplete) {
    const missing = input.missingIdentityLabels?.length
      ? ` Still needed: ${input.missingIdentityLabels.join(", ")}.`
      : "";
    return {
      enabled: false,
      reason: `Complete Step 1 first.${missing}`,
      checklist,
    };
  }
  if (input.permission === "error") {
    return {
      enabled: false,
      reason: "We could not verify your AI access. Reload the page to try again.",
      checklist,
    };
  }
  if (input.permission === null) {
    return {
      enabled: false,
      reason: "Checking your AI access… try again in a moment.",
      checklist,
    };
  }
  return { enabled: true, reason: null, checklist };
}

export function describeAiHttpError(status: number): string {
  switch (status) {
    case 401:
      return "Your sign-in has expired. Please sign in again and retry.";
    case 403:
      return "Your account is not allowed to use AI drafting. Ask a Studio admin to grant AI access.";
    case 429:
      return "AI is busy or the usage limit was reached. Wait a minute and try again.";
    case 502:
    case 503:
    case 504:
      return "The AI service is temporarily unavailable. Please try again shortly.";
    default:
      return `AI drafting could not finish (code ${status}). Please try again; if it keeps failing, tell an admin.`;
  }
}
