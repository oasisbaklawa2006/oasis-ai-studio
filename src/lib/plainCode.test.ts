import { describe, expect, it } from "vitest";
import { plainCode } from "./plainCode";

describe("plainCode", () => {
  it("turns a stored value into words", () => {
    expect(plainCode("pending_review")).toBe("Pending review");
    expect(plainCode("DIRECT_ALIAS_MATCH")).toBe("Direct alias match");
    expect(plainCode("catalogue_contributor")).toBe("Catalogue contributor");
  });

  it("shows a dash when there is nothing", () => {
    expect(plainCode(null)).toBe("—");
    expect(plainCode(undefined)).toBe("—");
    expect(plainCode("")).toBe("—");
  });
});
