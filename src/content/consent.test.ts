import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { CONSENT, LEGAL_TEXT_PENDING, MARKETING_VERSION, NOTICE_VERSION, RESEARCH_VERSION } from "./consent";

/**
 * Each text, fingerprinted next to the version it was published under. When a text changes, this
 * test fails until its version is bumped (so founders are asked again) and the fingerprint below
 * is updated in the same change.
 */
const RECORDED = {
  notice: { version: "2026-12-age18", fingerprint: "364f8a027124a131" },
  research: { version: "2026-11", fingerprint: "93af926564090baf" },
  marketing: { version: "2026-12", fingerprint: "f0899cd735f0dbf6" },
};

const fingerprint = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex").slice(0, 16);
const texts = {
  notice: { title: CONSENT.title, intro: CONSENT.intro, sections: CONSENT.sections, essential: CONSENT.purposes.essential, age: CONSENT.ageConfirmation },
  research: CONSENT.purposes.research,
  marketing: CONSENT.purposes.marketing,
};
const versions = { notice: NOTICE_VERSION, research: RESEARCH_VERSION, marketing: MARKETING_VERSION };

describe("consent text and versions", () => {
  for (const part of ["notice", "research", "marketing"] as const) {
    it(`the ${part} text matches the fingerprint recorded for its version`, () => {
      const now = { version: versions[part], fingerprint: fingerprint(texts[part]) };
      expect(now, `The ${part} text or version changed. Bump its version in src/content/consent.ts if the text changed, then record ${JSON.stringify(now)} here.`).toEqual(RECORDED[part]);
    });
  }

  it("keeps the research text of 2026-11, so the backfilled research answers still count", () => {
    expect(RESEARCH_VERSION).toBe("2026-11");
    expect(CONSENT.purposes.research.label).toBe("Allow anonymised research use");
  });

  it("asks for the age confirmation in the notice, recorded through the notice version", () => {
    expect(CONSENT.ageConfirmation).toBe("I confirm that I am 18 years or older.");
    expect(NOTICE_VERSION).toBe("2026-12-age18");
    // record_consent accepts a version of 1 to 40 characters.
    expect(NOTICE_VERSION.length).toBeLessThanOrEqual(40);
  });

  it("does not ask about analytics, which the product does not use", () => {
    expect(CONSENT.purposes.analytics.shown).toBe(false);
  });

  it("marks the wording as pending until the lawyer's text is in", () => {
    expect(LEGAL_TEXT_PENDING).toBe(true);
  });
});
