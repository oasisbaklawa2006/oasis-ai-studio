import { describe, expect, it } from "vitest";
import retired from "./test/retiredStaffWording.json";

// Release check G3-12: staff screens do not print table names, build phases or developer words.
// The wording each screen used to show is listed as [file, wording] pairs in the JSON fixture.
const sources = new Map(
  Object.entries(
    import.meta.glob("/src/**/*.{ts,tsx}", {
      query: "?raw",
      import: "default",
      eager: true,
    }) as Record<string, string>,
  ),
);

const flatten = (text: string) => text.replace(/\{" "\}/g, " ").replace(/\s+/g, " ");

describe("staff screens use plain words", () => {
  it.each(retired)("%s no longer says %s", (file, wording) => {
    const source = sources.get(`/${file}`);
    expect(source, file).toBeDefined();
    expect(flatten(String(source))).not.toContain(wording);
  });
});
