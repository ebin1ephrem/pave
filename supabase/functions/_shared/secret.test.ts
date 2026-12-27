import { describe, expect, it } from "vitest";
import { safeEqual } from "./secret";

describe("safeEqual", () => {
  it("matches identical values", async () => {
    expect(await safeEqual("test-value-123", "test-value-123")).toBe(true);
  });
  it("rejects different values of the same length", async () => {
    expect(await safeEqual("test-value-123", "test-value-124")).toBe(false);
  });
  it("rejects different lengths", async () => {
    expect(await safeEqual("short", "short-but-longer")).toBe(false);
    expect(await safeEqual("short-but-longer", "short")).toBe(false);
  });
  it("never matches empty or missing values", async () => {
    expect(await safeEqual("", "")).toBe(false);
    expect(await safeEqual(undefined, undefined)).toBe(false);
    expect(await safeEqual(null, null)).toBe(false);
    expect(await safeEqual("value", "")).toBe(false);
    expect(await safeEqual("", "value")).toBe(false);
    expect(await safeEqual(undefined, "value")).toBe(false);
  });
});
