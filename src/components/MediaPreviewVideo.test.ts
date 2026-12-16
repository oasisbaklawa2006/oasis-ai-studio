import { describe, expect, it } from "vitest";

import { MediaPreviewVideo } from "@/components/MediaPreviewVideo";

/** MediaPreviewVideo is a pure component, so its returned element can be inspected without rendering markup. */
const render = (url: string | null | undefined) => MediaPreviewVideo({ url, className: "c" });

describe("MediaPreviewVideo", () => {
  it("renders a video element for a valid https URL", () => {
    const el = render("https://cdn.example.com/clip.mp4");
    expect(el.type).toBe("video");
    expect((el.props as { src: string }).src).toBe("https://cdn.example.com/clip.mp4");
  });

  it("accepts a root-relative URL", () => {
    const el = render("/media/clip.mp4");
    expect(el.type).toBe("video");
  });

  it.each([
    ["javascript: scheme", "javascript:alert(1)"],
    ["data: html", "data:text/html;base64,PHNjcmlwdD4="],
    ["protocol-relative", "//evil.example.com/x.mp4"],
    ["quote injection", 'https://a.example.com/x.mp4" onerror="alert(1)'],
    ["backslash", "https://a.example.com\\x.mp4"],
    ["empty", ""],
    ["null", null],
    ["undefined", undefined],
  ])("renders no video element for %s", (_label, url) => {
    const el = render(url);
    expect(el.type).toBe("div");
    expect(JSON.stringify(el.props)).not.toContain("alert(1)");
  });
});
