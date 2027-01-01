import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { expect, it } from "vitest";
import { AccessRestricted } from "./AccessRestricted";

it("gives a restricted page its heading", () => {
  const html = renderToStaticMarkup(
    <MemoryRouter>
      <AccessRestricted />
    </MemoryRouter>,
  );
  expect(html).toMatch(/<h1[^>]*>Access restricted<\/h1>/);
});
