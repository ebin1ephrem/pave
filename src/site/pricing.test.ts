import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { SITE } from "./config";
import { ON_REQUEST, bandRange, launchOfferActive, priceLabel, shownBands } from "./pricing";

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
  it("states the Midline rule: included for programs longer than 5 months, Benchmark and Endline for shorter ones", () => {
    expect(SITE.pricing.midlineRule).toBe("Midline is included for programs longer than 5 months. Shorter programs get Benchmark and Endline.");
  });
  it("gives the first 5 startups in each program free, as credit", () => {
    expect(SITE.pricing.freeStartups).toBe("The first 5 startups in each program are free, as credit.");
  });
  it("keeps the Emerging Markets Edition and the assessment service hidden", () => {
    expect(SITE.showEmergingMarkets).toBe(false);
    expect(SITE.showAssessmentService).toBe(false);
  });
  it("includes Benchmark and Endline in one evaluation", () => {
    const text = SITE.pricing.included.join(" ");
    expect(text).toMatch(/Benchmark/);
    expect(text).toMatch(/Endline/);
  });
});

describe("launch offer", () => {
  const ends = SITE.pricing.launchOffer.endsAt;

  it("is 50% off until 31 March 2027", () => {
    expect(SITE.pricing.launchOffer.text).toBe("Launch offer: 50% off until 31 March 2027.");
    expect(ends).toBe("2027-04-01T00:00:00+05:30");
  });

  it("shows through the last minute of 31 March 2027 in India, and is hidden from 1 April", () => {
    expect(launchOfferActive(ends, new Date("2026-12-21T12:00:00Z"))).toBe(true);
    expect(launchOfferActive(ends, new Date("2027-03-31T23:59:00+05:30"))).toBe(true);
    expect(launchOfferActive(ends, new Date("2027-04-01T00:00:00+05:30"))).toBe(false);
    expect(launchOfferActive(ends, new Date("2027-04-02T00:00:00Z"))).toBe(false);
    expect(launchOfferActive(ends, new Date("2028-01-01T00:00:00Z"))).toBe(false);
  });

  it("is hidden when the end date cannot be read", () => {
    expect(launchOfferActive("not a date", new Date("2026-12-21T12:00:00Z"))).toBe(false);
  });
});
