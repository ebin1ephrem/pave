import { describe, expect, it } from "vitest";
import { FLOAT_AFTER_PX, scrollFraction } from "./scroll-chrome";

describe("scrollFraction", () => {
  it("runs from 0 at the top to 1 at the bottom", () => {
    expect(scrollFraction(0, 3000, 1000)).toBe(0);
    expect(scrollFraction(1000, 3000, 1000)).toBe(0.5);
    expect(scrollFraction(2000, 3000, 1000)).toBe(1);
  });

  it("stays within 0 and 1 when the browser overscrolls", () => {
    expect(scrollFraction(-40, 3000, 1000)).toBe(0);
    expect(scrollFraction(2100, 3000, 1000)).toBe(1);
  });

  it("is 0 on a page that does not scroll", () => {
    expect(scrollFraction(0, 800, 1000)).toBe(0);
  });
});

it("the header floats after about 40px of scroll", () => {
  expect(FLOAT_AFTER_PX).toBe(40);
});
