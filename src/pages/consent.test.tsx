import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NOTHING_NEEDED, type ConsentNeeds } from "@/auth/consent";
import { CONSENT, SHOW_MARKETING_CHOICE } from "@/content/consent";
import { ConsentView, canContinue } from "./consent";

const NOTICE: ConsentNeeds = { notice: true, marketing: false, any: true };
const ALL: ConsentNeeds = { notice: true, marketing: true, any: true };
/** The screen as shipped: marketing follows SHOW_MARKETING_CHOICE (off). */
const render = (needs: ConsentNeeds = NOTICE) =>
  renderToStaticMarkup(<ConsentView needs={needs} busy={false} error={null} onAccept={() => undefined} onSignOut={() => undefined} />);
/** The screen with the marketing choice switched back on. */
const renderWithMarketing = (needs: ConsentNeeds = ALL) =>
  renderToStaticMarkup(<ConsentView needs={needs} busy={false} error={null} onAccept={() => undefined} onSignOut={() => undefined} showMarketing />);
const checkboxes = (html: string) => html.match(/<input[^>]*type="checkbox"[^>]*>/g) ?? [];
const RESEARCH_NOTICE =
  "Your program has agreed that anonymised results are used for Merstra&#x27;s research. Before research use we remove names and details that identify a startup or a person, and we publish only combined figures for groups of at least 5 startups.";

afterEach(() => vi.unstubAllEnvs());

describe("the consent screen", () => {
  it("shows the notice with the essential purpose as required, with no checkbox of its own", () => {
    const html = render();
    expect(html).toContain(CONSENT.title);
    expect(html).toContain(CONSENT.purposes.essential.label);
    expect(html).toContain("Required");
    // Only the age confirmation has a checkbox.
    expect(checkboxes(html)).toHaveLength(1);
    expect(html).not.toMatch(/<input[^>]*id="consent-essential"/);
  });

  it("states that the program has agreed to research use, as a notice with no control", () => {
    const html = render();
    expect(CONSENT.programResearch.body).toBe(
      "Your program has agreed that anonymised results are used for Merstra's research. Before research use we remove names and details that identify a startup or a person, and we publish only combined figures for groups of at least 5 startups.",
    );
    expect(html).toContain(RESEARCH_NOTICE);
    expect(html).not.toContain('id="consent-research"');
    expect(html).not.toContain(CONSENT.purposes.research.label);
    // The notice section holds text only: no input, switch or button.
    const section = html.slice(html.indexOf('aria-labelledby="consent-program-research"'), html.indexOf("</section>", html.indexOf('aria-labelledby="consent-program-research"')));
    expect(section).toContain(RESEARCH_NOTICE);
    expect(section).not.toMatch(/<input|<button|role="switch"/);
  });

  it("shows no marketing control while SHOW_MARKETING_CHOICE is off, even if marketing were needed", () => {
    expect(SHOW_MARKETING_CHOICE).toBe(false);
    for (const needs of [NOTICE, ALL]) {
      const html = render(needs);
      expect(html).not.toContain('id="consent-marketing"');
      expect(html).not.toContain(CONSENT.purposes.marketing.label);
      expect(html).not.toContain(CONSENT.optionalHeading);
      expect(checkboxes(html)).toHaveLength(1);
    }
  });

  it("offers marketing as an unticked choice once switched back on, and still no research control", () => {
    const html = renderWithMarketing();
    expect(html).toContain('id="consent-marketing"');
    expect(html).toContain(CONSENT.purposes.marketing.label);
    expect(html).not.toContain('id="consent-research"');
    expect(html).toContain(RESEARCH_NOTICE);
    for (const box of checkboxes(html)) expect(box).not.toMatch(/checked/);
    expect(checkboxes(html)).toHaveLength(2);
  });

  it("never shows analytics", () => {
    expect(render()).not.toContain(CONSENT.purposes.analytics.label);
  });

  it("asks only what still needs an answer", () => {
    const onlyMarketing = renderWithMarketing({ notice: false, marketing: true, any: true });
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

  it("shows the final wording plainly, with no pending marker in development or production", () => {
    for (const dev of [true, false]) {
      vi.stubEnv("DEV", dev);
      const html = render();
      expect(html).not.toContain("data-pending");
      expect(html).not.toContain("Consent wording");
      expect(html).toContain(CONSENT.title);
      expect(html).toContain(CONSENT.ageConfirmation);
    }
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
      const onlyMarketing: ConsentNeeds = { notice: false, marketing: true, any: true };
      expect(renderWithMarketing(onlyMarketing)).not.toContain('id="consent-age"');
      expect(canContinue(onlyMarketing, false, false)).toBe(true);
    });
  });
});
