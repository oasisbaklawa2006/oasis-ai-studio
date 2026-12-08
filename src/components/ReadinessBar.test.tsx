import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ReadinessBar } from "./ReadinessBar";

const has = (markup: string, text: string): boolean => markup.includes(text);

describe("ReadinessBar", () => {
  it("shows Ready with icon and text, and no jump control, when nothing blocks", () => {
    const html = renderToStaticMarkup(
      <ReadinessBar blockers={[]} renderBlocker={(b) => b} onJumpFirst={() => {}} />,
    );
    expect(has(html, 'data-state="ready"')).toBe(true);
    expect(has(html, "Ready")).toBe(true);
    expect(has(html, "status-ready")).toBe(true);
    expect(has(html, "Jump to first blocker")).toBe(false);
  });

  it("lists blockers, counts them with tabular figures and offers a first-blocker jump", () => {
    const html = renderToStaticMarkup(
      <ReadinessBar
        blockers={["Product name", "SKU"]}
        renderBlocker={(b) => <span>{b}</span>}
        onJumpFirst={() => {}}
      />,
    );
    expect(has(html, 'data-state="blocked"')).toBe(true);
    expect(has(html, "Blocked")).toBe(true);
    expect(has(html, "2 blockers to resolve")).toBe(true);
    expect(has(html, "tabular-nums")).toBe(true);
    expect(has(html, "Product name")).toBe(true);
    expect(has(html, "Jump to first blocker")).toBe(true);
    expect(has(html, "status-warning")).toBe(true);
  });

  it("omits the jump control when no handler is supplied and pluralises one blocker", () => {
    const html = renderToStaticMarkup(<ReadinessBar blockers={["SKU"]} renderBlocker={(b) => b} />);
    expect(has(html, "1 blocker to resolve")).toBe(true);
    expect(has(html, "Jump to first blocker")).toBe(false);
  });
});
