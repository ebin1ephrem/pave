import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import * as consentModule from "./consent";
import { CONSENT, MARKETING_VERSION, NOTICE_VERSION, RESEARCH_VERSION } from "./consent";

/**
 * Each text, fingerprinted next to the version it was published under. When a text changes, this
 * test fails until its version is bumped (so founders are asked again) and the fingerprint below
 * is updated in the same change.
 */
const RECORDED = {
  notice: { version: "2026-12-24", fingerprint: "2ea71bbbcf9e6bb3" },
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
    // Issued after "2026-12-age18", the first version accepted with the age box, so it records it too.
    expect(NOTICE_VERSION).toBe("2026-12-24");
    // record_consent accepts a version of 1 to 40 characters.
    expect(NOTICE_VERSION.length).toBeLessThanOrEqual(40);
  });

  it("does not ask about analytics, which the product does not use", () => {
    expect(CONSENT.purposes.analytics.shown).toBe(false);
  });

  it("is final wording: no pending flag and no placeholder markers", () => {
    expect("LEGAL_TEXT_PENDING" in consentModule).toBe(false);
    const source = readFileSync(join(__dirname, "consent.ts"), "utf8");
    expect(source).not.toMatch(/\[LEGAL\]|\[CONFIRM\]|\[TBD\]|LEGAL_TEXT_PENDING|pending/i);
  });

  it("says only what the Privacy Policy says about the evidence, who sees it and how long it is kept", () => {
    expect(CONSENT.intro).toBe("PAVE stores your answers, the evidence you add and your results. Here is what that means for your data.");
    expect(CONSENT.intro).not.toContain("evidence behind it");
    const [collected, who, kept] = CONSENT.sections.map((s) => s.body);
    expect(collected).toContain("your answers, evidence links and files, scores, comments, reviews and 90-day plans");
    expect(who).toContain("Merstra admins can open any startup, and each time is logged with a reason.");
    expect(who).not.toContain("Merstra staff");
    expect(kept).toContain("kept until deletion is requested");
    expect(kept).toContain("within 14 days");
  });
});
