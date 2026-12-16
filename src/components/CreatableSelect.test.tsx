import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CreatableSelect } from "./CreatableSelect";

const options = [
  { v: "TIN", label: "Silver Tin" },
  { v: "RBOX", label: "Rigid Box" },
];

describe("CreatableSelect", () => {
  it("renders the selected option label on an accessible combobox", () => {
    const html = renderToStaticMarkup(
      <CreatableSelect value="RBOX" onChange={() => {}} options={options} ariaLabel="Packaging" />,
    );
    expect(html).toContain('role="combobox"');
    expect(html).toContain('aria-label="Packaging"');
    expect(html).toContain("Rigid Box");
  });

  it("shows the placeholder when nothing is selected", () => {
    const html = renderToStaticMarkup(
      <CreatableSelect
        value=""
        onChange={() => {}}
        options={options}
        ariaLabel="Packaging"
        placeholder="Pick packaging"
      />,
    );
    expect(html).toContain("Pick packaging");
  });
});
