import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { SITE } from "./config";
import { ON_REQUEST, bandRange, priceLabel, shownBands } from "./pricing";

describe("priceLabel", () => {
  it("shows a configured price", () => {
    expect(priceLabel("EUR 100")).toBe("EUR 100");
  });
  it("reads On request when no price is set", () => {
    expect(priceLabel(null)).toBe(ON_REQUEST);
    expect(priceLabel(undefined)).toBe(ON_REQUEST);
    expect(priceLabel("  ")).toBe(ON_REQUEST);
  });
});

describe("bandRange", () => {
  it("describes closed, open and single-value bands", () => {
    expect(bandRange(1, 24)).toBe("1 to 24 evaluations");
    expect(bandRange(100, null)).toBe("100 or more evaluations");
    expect(bandRange(1, 1)).toBe("1 evaluation");
  });
});

describe("shownBands", () => {
  it("shows nothing while every band is a placeholder", () => {
    expect(shownBands([{ from: null, to: null, price: null }])).toEqual([]);
  });
  it("shows set bands in order, with On request for a missing price", () => {
    expect(
      shownBands([
        { from: 100, to: null, price: null },
        { from: null, to: null, price: "ignored" },
        { from: 1, to: 24, price: "X" },
      ]),
    ).toEqual([
      { range: "1 to 24 evaluations", price: "X" },
      { range: "100 or more evaluations", price: ON_REQUEST },
    ]);
  });
  it("leaves out a band whose bounds are the wrong way round or not whole numbers", () => {
    expect(shownBands([{ from: 10, to: 5, price: null }, { from: 0, to: 5, price: null }, { from: 2.5, to: null, price: null }])).toEqual([]);
  });
});

describe("SITE.pricing", () => {
  it("publishes no figures until they are confirmed", () => {
    expect(SITE.pricing.perEvaluation).toBeNull();
    expect(SITE.pricing.volumeBands.every((b) => b.from === null && b.to === null && b.price === null)).toBe(true);
  });
  it("leaves the Midline question open and out of the visible copy", () => {
    expect(SITE.pricing.midlineIncluded).toBeNull();
    const visible = [...SITE.pricing.included, SITE.pricing.pilotNote].join(" ");
    expect(visible).not.toMatch(/midline/i);
    const page = readFileSync(join(__dirname, "pages", "pricing.tsx"), "utf8");
    const pricingSection = page.slice(0, page.indexOf("Emerging Markets Edition"));
    expect(pricingSection).not.toMatch(/midline/i);
  });
  it("includes Benchmark and Endline in one evaluation", () => {
    const text = SITE.pricing.included.join(" ");
    expect(text).toMatch(/Benchmark/);
    expect(text).toMatch(/Endline/);
  });
});
