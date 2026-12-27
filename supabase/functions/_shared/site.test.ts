import { describe, expect, it } from "vitest";
import { siteFromEnv } from "./site";

describe("siteFromEnv", () => {
  it("accepts an https origin and strips the trailing slash", () => {
    expect(siteFromEnv("https://app.example.com")).toBe("https://app.example.com");
    expect(siteFromEnv(" https://app.example.com/ ")).toBe("https://app.example.com");
  });
  it("accepts http on localhost", () => {
    expect(siteFromEnv("http://localhost:5173")).toBe("http://localhost:5173");
  });
  it("refuses http on a real host", () => {
    expect(() => siteFromEnv("http://app.example.com")).toThrow(/SITE_URL/);
  });
  it("refuses empty, malformed, paths and credentials", () => {
    for (const v of [undefined, null, "", "not a url", "javascript:alert(1)", "https://app.example.com/x", "https://u:p@app.example.com", "https://app.example.com?x=1"]) {
      expect(() => siteFromEnv(v)).toThrow(/SITE_URL/);
    }
  });
});
