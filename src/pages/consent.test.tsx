import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NOTHING_NEEDED, type ConsentNeeds } from "@/auth/consent";
import { CONSENT } from "@/content/consent";
import { ConsentView, canContinue } from "./consent";

const ALL: ConsentNeeds = { notice: true, research: true, marketing: true, any: true };
const render = (needs: ConsentNeeds = ALL) =>
  renderToStaticMarkup(<ConsentView needs={needs} busy={false} error={null} onAccept={() => undefined} onSignOut={() => undefined} />);
const checkboxes = (html: string) => html.match(/<input[^>]*type="checkbox"[^>]*>/g) ?? [];

afterEach(() => vi.unstubAllEnvs());

describe("the consent screen", () => {
  it("shows the notice with the essential purpose as required, with no checkbox of its own", () => {
    const html = render();
    expect(html).toContain(CONSENT.title);
    expect(html).toContain(CONSENT.purposes.essential.label);
    expect(html).toContain("Required");
    // The essential purpose has no checkbox: the two optional choices and the age confirmation do.
    expect(checkboxes(html)).toHaveLength(3);
    expect(html).not.toMatch(/<input[^>]*id="consent-essential"/);
  });

  it("offers research and marketing as separate choices, both unticked", () => {
    const html = render();
    const boxes = checkboxes(html);
    expect(html).toContain('id="consent-research"');
    expect(html).toContain('id="consent-marketing"');
    expect(html).toContain(CONSENT.purposes.research.label);
    expect(html).toContain(CONSENT.purposes.marketing.label);
    for (const box of boxes) expect(box).not.toMatch(/checked/);
    expect(boxes.filter((b) => /consent-(research|marketing)/.test(b))).toHaveLength(2);
  });

  it("never shows analytics", () => {
    expect(render()).not.toContain(CONSENT.purposes.analytics.label);
  });

  it("asks only what still needs an answer", () => {
    const onlyMarketing = render({ notice: false, research: false, marketing: true, any: true });
    expect(onlyMarketing).toContain('id="consent-marketing"');
    expect(onlyMarketing).not.toContain('id="consent-research"');
    // An optional choice alone: the notice was accepted with the age confirmation, so no age box.
    expect(onlyMarketing).not.toContain('id="consent-age"');
    const noticeOnly = render({ ...NOTHING_NEEDED, notice: true, any: true });
    expect(checkboxes(noticeOnly)).toHaveLength(1);
    expect(noticeOnly).toContain('id="consent-age"');
    expect(noticeOnly).toContain(CONSENT.purposes.essential.label);
  });

  it("keeps the same two buttons", () => {
    const html = render();
    expect(html).toContain(CONSENT.accept);
    expect(html).toContain(CONSENT.decline);
    expect(CONSENT.decline).toBe("Not now, sign out");
  });

  it("outlines the wording as pending in development, the age line included", () => {
    vi.stubEnv("DEV", true);
    const html = render();
    expect(html).toContain('data-pending="Consent wording: final text from the lawyer"');
    // The age line sits inside the pending outline.
    const pending = html.slice(html.indexOf("data-pending="));
    expect(pending).toContain(CONSENT.ageConfirmation);
  });

  it("never shows the pending marker in production", () => {
    vi.stubEnv("DEV", false);
    const html = render();
    expect(html).not.toContain("data-pending");
    expect(html).not.toContain("Consent wording");
    expect(html).toContain(CONSENT.title);
  });

  describe("age confirmation", () => {
    const ageBox = (html: string) => checkboxes(html).find((b) => b.includes('id="consent-age"'));

    it("asks for it on the notice, as a required, unticked checkbox with its own label", () => {
      const html = render();
      const box = ageBox(html)!;
      expect(box).toBeDefined();
      expect(box).not.toMatch(/checked/);
      expect(box).toMatch(/required=""/);
      expect(box).toMatch(/aria-required="true"/);
      expect(html).toMatch(/<label for="consent-age"[^>]*>[\s\S]*?I confirm that I am 18 years or older\.[\s\S]*?<\/label>/);
    });

    it("keeps the native checkbox, so Tab and Space work and the site's focus ring shows", () => {
      const box = ageBox(render())!;
      expect(box).toMatch(/type="checkbox"/);
      expect(box).not.toMatch(/tabindex="-1"|outline-none|focus:outline-none|appearance-none|hidden|sr-only/);
    });

    it("wraps at 360 px: the label is a flex row whose text can shrink, with no fixed width", () => {
      const html = render();
      const label = html.match(/<label for="consent-age"[^>]*>/)![0];
      expect(label).toMatch(/flex/);
      expect(label).not.toMatch(/w-\[|whitespace-nowrap|min-w-\[/);
      expect(html).toMatch(/<span class="min-w-0[^"]*">I confirm that I am 18 years or older\./);
    });

    it("disables the continue button until it is ticked", () => {
      const html = render();
      expect(html).toMatch(new RegExp(`<button[^>]*disabled=""[^>]*>${CONSENT.accept}</button>`));
      expect(canContinue(ALL, false, false)).toBe(false);
      expect(canContinue(ALL, true, false)).toBe(true);
      expect(canContinue(ALL, true, true)).toBe(false);
    });

    it("is not asked when only an optional choice is asked: the accepted notice already recorded it", () => {
      const onlyResearch: ConsentNeeds = { notice: false, research: true, marketing: false, any: true };
      expect(render(onlyResearch)).not.toContain('id="consent-age"');
      expect(canContinue(onlyResearch, false, false)).toBe(true);
    });
  });
});
