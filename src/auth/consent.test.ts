import { describe, expect, it } from "vitest";
import { SHOW_MARKETING_CHOICE } from "@/content/consent";
import { CURRENT_VERSIONS, fromMyConsent, needsConsent, recordConsentArgs, type StoredConsent } from "./consent";

const V = { notice: "n2", research: "r1", marketing: "m1" };
const answered: StoredConsent = { noticeVersion: "n2", research: false, researchVersion: "r1", marketing: false, marketingVersion: "m1" };

describe("needsConsent", () => {
  it("hides the marketing choice until a newsletter exists", () => {
    expect(SHOW_MARKETING_CHOICE).toBe(false);
  });
  it("asks a new person the notice only: research is decided by the program, marketing is hidden", () => {
    expect(needsConsent(null, V)).toEqual({ notice: true, marketing: false, any: true });
  });
  it("never asks about research, even when it was never answered or its text changed", () => {
    expect(needsConsent({ ...answered, researchVersion: null }, V)).toEqual({ notice: false, marketing: false, any: false });
    expect(needsConsent(answered, { ...V, research: "r2" })).toEqual({ notice: false, marketing: false, any: false });
  });
  it("lets a founder who accepted the notice but never answered research or marketing straight in", () => {
    expect(needsConsent({ ...answered, researchVersion: null, marketingVersion: null }, V).any).toBe(false);
  });
  it("asks only the notice again when the notice changes", () => {
    expect(needsConsent(answered, { ...V, notice: "n3" })).toEqual({ notice: true, marketing: false, any: true });
  });
  describe("with the marketing choice switched back on", () => {
    it("asks a new person the notice and marketing", () => {
      expect(needsConsent(null, V, true)).toEqual({ notice: true, marketing: true, any: true });
    });
    it("asks nothing once both were answered, even when marketing was no", () => {
      expect(needsConsent(answered, V, true)).toEqual({ notice: false, marketing: false, any: false });
    });
    it("asks marketing of someone who answered before it existed", () => {
      expect(needsConsent({ ...answered, marketingVersion: null }, V, true)).toEqual({ notice: false, marketing: true, any: true });
    });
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
  it("records the notice and never sends research, so an earlier research answer is kept", () => {
    expect(recordConsentArgs({ notice: true, marketing: false, any: true }, { marketing: false }, V)).toEqual({ _notice_version: "n2" });
  });
  it("sends marketing only when the screen asked it", () => {
    expect(recordConsentArgs({ notice: true, marketing: true, any: true }, { marketing: true }, V)).toEqual({
      _notice_version: "n2",
      _marketing: true,
      _marketing_version: "m1",
    });
  });
});
