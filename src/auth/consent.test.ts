import { describe, expect, it } from "vitest";
import { CURRENT_VERSIONS, fromMyConsent, needsConsent, recordConsentArgs, type StoredConsent } from "./consent";

const V = { notice: "n2", research: "r1", marketing: "m1" };
const answered: StoredConsent = { noticeVersion: "n2", research: false, researchVersion: "r1", marketing: false, marketingVersion: "m1" };

describe("needsConsent", () => {
  it("asks a new person everything", () => {
    expect(needsConsent(null, V)).toEqual({ notice: true, research: true, marketing: true, any: true });
  });
  it("asks nothing once every part was answered for the current text, even when both choices were no", () => {
    expect(needsConsent(answered, V)).toEqual({ notice: false, research: false, marketing: false, any: false });
  });
  it("asks only the notice again when the notice changes, keeping the choices", () => {
    expect(needsConsent(answered, { ...V, notice: "n3" })).toEqual({ notice: true, research: false, marketing: false, any: true });
  });
  it("asks only research again when its text changes", () => {
    expect(needsConsent({ ...answered, research: true }, { ...V, research: "r2" })).toEqual({ notice: false, research: true, marketing: false, any: true });
  });
  it("asks marketing of someone who answered before it existed (the backfilled founders)", () => {
    expect(needsConsent({ ...answered, marketingVersion: null }, V)).toEqual({ notice: false, research: false, marketing: true, any: true });
  });
  it("uses the content module's versions by default", () => {
    expect(needsConsent({ noticeVersion: CURRENT_VERSIONS.notice, research: true, researchVersion: CURRENT_VERSIONS.research, marketing: false, marketingVersion: CURRENT_VERSIONS.marketing }).any).toBe(false);
  });
});

describe("fromMyConsent", () => {
  it("reads the my_consent() row, and no row as never answered", () => {
    expect(fromMyConsent(null)).toBeNull();
    expect(fromMyConsent({ notice_version: "n2", research: true, research_version: "r1", marketing: null, marketing_version: null })).toEqual({
      noticeVersion: "n2",
      research: true,
      researchVersion: "r1",
      marketing: false,
      marketingVersion: null,
    });
  });
});

describe("recordConsentArgs", () => {
  it("always records the notice, and only the choices that were asked", () => {
    expect(recordConsentArgs({ notice: true, research: true, marketing: true, any: true }, { research: true, marketing: false }, V)).toEqual({
      _notice_version: "n2",
      _research: true,
      _research_version: "r1",
      _marketing: false,
      _marketing_version: "m1",
    });
    // Research was not on the screen: it is left out, so the stored choice is kept.
    expect(recordConsentArgs({ notice: false, research: false, marketing: true, any: true }, { research: false, marketing: true }, V)).toEqual({
      _notice_version: "n2",
      _marketing: true,
      _marketing_version: "m1",
    });
  });
});
