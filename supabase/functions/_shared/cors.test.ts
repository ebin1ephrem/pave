import { describe, expect, it } from "vitest";
import { corsHeaders, isAllowedOrigin, parseOrigins } from "./cors";

const allowed = parseOrigins(" https://app.example.com/ , http://localhost:5173,, ");

describe("parseOrigins", () => {
  it("trims spaces and trailing slashes and drops empty entries", () => {
    expect([...allowed]).toEqual(["https://app.example.com", "http://localhost:5173"]);
  });
  it("is empty when unset", () => {
    expect(parseOrigins(undefined).size).toBe(0);
    expect(parseOrigins("").size).toBe(0);
  });
});

describe("corsHeaders", () => {
  it("reflects a listed origin", () => {
    expect(corsHeaders("https://app.example.com", allowed)["Access-Control-Allow-Origin"]).toBe("https://app.example.com");
    expect(corsHeaders("http://localhost:5173", allowed)["Access-Control-Allow-Origin"]).toBe("http://localhost:5173");
  });
  it("never reflects an unlisted, null or lookalike origin", () => {
    for (const o of ["https://evil.test", "null", null, undefined, "", "https://app.example.com.evil.io", "http://app.example.com", "https://app.example.com:8443"]) {
      expect(corsHeaders(o, allowed)["Access-Control-Allow-Origin"]).toBeUndefined();
      expect(isAllowedOrigin(o, allowed)).toBe(false);
    }
  });
  it("never sends a wildcard and always varies on Origin", () => {
    const h = corsHeaders("https://evil.test", allowed);
    expect(Object.values(h)).not.toContain("*");
    expect(h.Vary).toBe("Origin");
  });
  it("allows nothing when the list is empty", () => {
    expect(corsHeaders("https://app.example.com", parseOrigins(""))["Access-Control-Allow-Origin"]).toBeUndefined();
  });
});
