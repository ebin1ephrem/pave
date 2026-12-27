import { describe, expect, it } from "vitest";
import { safeHref } from "./safe-href";

describe("safeHref", () => {
  it("keeps http and https links, trimmed", () => {
    expect(safeHref("https://startup.io")).toBe("https://startup.io");
    expect(safeHref("  http://startup.io/about?x=1 ")).toBe("http://startup.io/about?x=1");
    expect(safeHref("HTTPS://Startup.io")).toBe("HTTPS://Startup.io");
  });

  it("refuses every other scheme, relative links, text and empty values", () => {
    for (const bad of [
      "javascript:alert(1)",
      " JavaScript:alert(1)",
      "java\tscript:alert(1)",
      "data:text/html,<script>alert(1)</script>",
      "vbscript:msgbox(1)",
      "file:///etc/passwd",
      "//evil.example",
      "/founder",
      "startup.io",
      "https://",
      "https://exa mple.org",
      "",
      "   ",
      null,
      undefined,
    ]) {
      expect(safeHref(bad), String(bad)).toBeNull();
    }
  });
});
