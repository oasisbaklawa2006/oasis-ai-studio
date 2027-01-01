import { describe, expect, it } from "vitest";
import { plainError } from "./plainError";

describe("plainError", () => {
  it.each([
    [new TypeError("Failed to fetch"), "Check your connection and try again."],
    [{ message: "upstream failure" }, "The server did not complete this. Try again."],
    [{ code: "x" }, "The server did not complete this. Try again."],
    ["permission denied for table products", "Your account is not allowed to do this."],
    [new Error("JWT expired"), "Your sign-in has ended. Sign in again."],
  ])("turns %o into words for staff", (error, words) => {
    expect(plainError(error)).toBe(words);
  });
});
