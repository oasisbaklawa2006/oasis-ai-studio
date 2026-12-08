import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ReadinessBar } from "./ReadinessBar";

describe("ReadinessBar", () => {
  it("shows Ready with icon and text, and no jump control, when nothing blocks", () => {
    const html = renderToStaticMarkup(
      <ReadinessBar blockers={[]} renderBlocker={(b) => b} onJumpFirst={() => {}} />,
    );
    expect(html).toContain('data-state="ready"');
    expect(html).toContain("Ready");
    expect(html).toContain("status-ready");
    expect(html).not.toContain("Jump to first blocker");
  });

  it("lists blockers, counts them with tabular figures and offers a first-blocker jump", () => {
    const html = renderToStaticMarkup(
      <ReadinessBar
        blockers={["Product name", "SKU"]}
        renderBlocker={(b) => <span>{b}</span>}
        onJumpFirst={() => {}}
      />,
    );
    expect(html).toContain('data-state="blocked"');
    expect(html).toContain("Blocked");
    expect(html).toContain("2 blockers to resolve");
    expect(html).toContain("tabular-nums");
    expect(html).toContain("Product name");
    expect(html).toContain("Jump to first blocker");
    expect(html).toContain("status-warning");
  });

  it("omits the jump control when no handler is supplied and pluralises one blocker", () => {
    const html = renderToStaticMarkup(<ReadinessBar blockers={["SKU"]} renderBlocker={(b) => b} />);
    expect(html).toContain("1 blocker to resolve");
    expect(html).not.toContain("Jump to first blocker");
  });
});
