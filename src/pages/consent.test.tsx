import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NOTHING_NEEDED, type ConsentNeeds } from "@/auth/consent";
import { CONSENT } from "@/content/consent";
import { ConsentView } from "./consent";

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
    // Only the two optional choices have checkboxes.
    expect(checkboxes(html)).toHaveLength(2);
  });

  it("offers research and marketing as separate choices, both unticked", () => {
    const html = render();
    const boxes = checkboxes(html);
    expect(html).toContain('id="consent-research"');
    expect(html).toContain('id="consent-marketing"');
    expect(html).toContain(CONSENT.purposes.research.label);
    expect(html).toContain(CONSENT.purposes.marketing.label);
    for (const box of boxes) expect(box).not.toMatch(/checked/);
  });

  it("never shows analytics", () => {
    expect(render()).not.toContain(CONSENT.purposes.analytics.label);
  });

  it("asks only what still needs an answer", () => {
    const onlyMarketing = render({ notice: false, research: false, marketing: true, any: true });
    expect(onlyMarketing).toContain('id="consent-marketing"');
    expect(onlyMarketing).not.toContain('id="consent-research"');
    const noticeOnly = render({ ...NOTHING_NEEDED, notice: true, any: true });
    expect(checkboxes(noticeOnly)).toHaveLength(0);
    expect(noticeOnly).toContain(CONSENT.purposes.essential.label);
  });

  it("keeps the same two buttons", () => {
    const html = render();
    expect(html).toContain(CONSENT.accept);
    expect(html).toContain(CONSENT.decline);
    expect(CONSENT.decline).toBe("Not now, sign out");
  });

  it("outlines the wording as pending in development", () => {
    vi.stubEnv("DEV", true);
    expect(render()).toContain('data-pending="Consent wording: final text from the lawyer"');
  });

  it("never shows the pending marker in production", () => {
    vi.stubEnv("DEV", false);
    const html = render();
    expect(html).not.toContain("data-pending");
    expect(html).not.toContain("Consent wording");
    expect(html).toContain(CONSENT.title);
  });
});
