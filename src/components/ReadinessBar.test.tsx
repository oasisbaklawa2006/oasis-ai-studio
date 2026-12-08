import { Children, isValidElement, type ReactNode } from "react";
import { describe, expect, it } from "vitest";
import { ReadinessBar, type ReadinessBarProps } from "./ReadinessBar";

type Node = { props: Record<string, unknown>; type: unknown };

/** Collects every element in the (hook-free) component's returned tree. */
function elements(node: ReactNode, out: Node[] = []): Node[] {
  if (!isValidElement(node)) return out;
  const el = node as unknown as Node;
  out.push(el);
  for (const child of Children.toArray(el.props.children as ReactNode)) elements(child, out);
  return out;
}

function text(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (!isValidElement(node)) return "";
  const el = node as unknown as Node;
  return Children.toArray(el.props.children as ReactNode)
    .map(text)
    .join("");
}

const render = (props: ReadinessBarProps) => {
  const root = ReadinessBar(props);
  return { root, all: elements(root), label: text(root) };
};

describe("ReadinessBar", () => {
  it("is ready, with icon + text and no jump control, when nothing blocks", () => {
    const { root, all, label } = render({
      blockers: [],
      renderBlocker: (b) => b,
      onJumpFirst: () => {},
    });
    const rootProps = (root as unknown as Node).props;
    expect(rootProps["data-state"]).toBe("ready");
    expect(String(rootProps.className)).toContain("status-ready");
    expect(label).toContain("Ready");
    expect(all.some((n) => n.type === "button")).toBe(false);
  });

  it("lists blockers with a tabular count and a first-blocker jump", () => {
    const jumped: string[] = [];
    const { root, all, label } = render({
      blockers: ["Product name", "SKU"],
      renderBlocker: (b) => b,
      onJumpFirst: (b) => jumped.push(b),
      firstActionable: "SKU",
    });
    const rootProps = (root as unknown as Node).props;
    expect(rootProps["data-state"]).toBe("blocked");
    expect(String(rootProps.className)).toContain("status-warning");
    expect(label).toContain("Blocked");
    expect(label).toContain("2 blockers to resolve");
    expect(label).toContain("Product name");
    expect(all.some((n) => String(n.props.className ?? "").includes("tabular-nums"))).toBe(true);
    const button = all.find((n) => n.type === "button");
    const onClick = button?.props.onClick;
    if (typeof onClick !== "function") throw new Error("jump button has no click handler");
    onClick();
    expect(jumped).toEqual(["SKU"]);
  });

  it("pluralises one blocker and omits the jump control without a handler", () => {
    const { all, label } = render({ blockers: ["SKU"], renderBlocker: (b) => b });
    expect(label).toContain("1 blocker to resolve");
    expect(all.some((n) => n.type === "button")).toBe(false);
  });

  it("omits the jump control when no blocker is actionable (hidden tab)", () => {
    const { all } = render({
      blockers: ["Private label MOQ & cost"],
      renderBlocker: (b) => b,
      onJumpFirst: () => {},
    });
    expect(all.some((n) => n.type === "button")).toBe(false);
  });

  it("announces status through a polite live region that excludes the button", () => {
    const { all } = render({
      blockers: ["SKU"],
      renderBlocker: (b) => b,
      onJumpFirst: () => {},
      firstActionable: "SKU",
    });
    const live = all.find((n) => n.props["aria-live"] === "polite");
    expect(live?.props.role).toBe("status");
    expect(elements(live as unknown as ReactNode).some((n) => n.type === "button")).toBe(false);
  });
});
