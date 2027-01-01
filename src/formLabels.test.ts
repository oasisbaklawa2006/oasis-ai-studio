import ts from "typescript";
import { describe, expect, it } from "vitest";

// P3-03: every field has a name a screen reader can announce.
const sources = Object.entries(
  import.meta.glob(["/src/**/*.tsx", "!/src/**/*.test.tsx", "!/src/components/ui/**"], {
    query: "?raw",
    import: "default",
    eager: true,
  }) as Record<string, string>,
);

const FIELDS = new Set(["input", "textarea", "select", "Input", "Textarea"]);
const LABELS = new Set(["label", "Label"]);

type Opening = ts.JsxOpeningElement | ts.JsxSelfClosingElement;

const isOpening = (node: ts.Node): node is Opening =>
  ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node);

function attribute(node: Opening, name: string, file: ts.SourceFile): string | undefined {
  for (const property of node.attributes.properties) {
    if (ts.isJsxAttribute(property) && property.name.getText(file) === name) {
      return property.initializer?.getText(file) ?? "";
    }
  }
  return undefined;
}

const normalise = (value: string) =>
  value.replace(/^\{\s*|\s*\}$/g, "").replace(/^["'`]|["'`]$/g, "");

function unnamedFields(path: string, text: string): string[] {
  const file = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const labelled = new Set<string>();
  const fields: { node: Opening; wrapped: boolean }[] = [];
  const visit = (node: ts.Node, wrapped: boolean) => {
    let inside = wrapped;
    if (isOpening(node)) {
      const tag = node.tagName.getText(file);
      const htmlFor = attribute(node, "htmlFor", file);
      if (htmlFor !== undefined) labelled.add(normalise(htmlFor));
      // A `<Field id="x">` renders `<label htmlFor="x">` for the control inside it.
      const fieldId = tag === "Field" ? attribute(node, "id", file) : undefined;
      if (fieldId !== undefined) labelled.add(normalise(fieldId));
      if (FIELDS.has(tag)) fields.push({ node, wrapped });
    }
    if (ts.isJsxElement(node) && LABELS.has(node.openingElement.tagName.getText(file)))
      inside = true;
    ts.forEachChild(node, (child) => {
      visit(child, inside);
    });
  };
  visit(file, false);

  return fields
    .filter(({ node, wrapped }) => {
      if (wrapped) return false;
      if (attribute(node, "aria-label", file) !== undefined) return false;
      if (attribute(node, "aria-labelledby", file) !== undefined) return false;
      const type = attribute(node, "type", file);
      if (type && normalise(type) === "hidden") return false;
      // Not rendered: a picker opened by a visible, named button.
      if (attribute(node, "hidden", file) !== undefined) return false;
      if (
        type &&
        normalise(type) === "file" &&
        /\bhidden\b/.test(attribute(node, "className", file) ?? "")
      )
        return false;
      const id = attribute(node, "id", file);
      return id === undefined || !labelled.has(normalise(id));
    })
    .map(({ node }) => {
      const line = file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1;
      return `${path}:${String(line)}`;
    });
}

describe("form fields", () => {
  it("all have a label, aria-label or aria-labelledby", () => {
    expect(sources.flatMap(([path, text]) => unnamedFields(path, text))).toEqual([]);
  });
});
