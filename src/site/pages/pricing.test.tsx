import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { SITE } from "@/site/config";
import Pricing from "./pricing";

const render = (now: Date) =>
  renderToStaticMarkup(
    <MemoryRouter initialEntries={["/pricing"]}>
      <Pricing now={now} />
    </MemoryRouter>,
  ).replaceAll("&#x27;", "'");

const BEFORE = new Date("2027-01-15T10:00:00Z");
const AFTER = new Date("2027-04-01T00:00:00+05:30");

describe("/pricing", () => {
  it("is priced per program, per startup, per evaluation, with the final price on request and Contact us to the demo page", () => {
    const html = render(BEFORE);
    expect(html).toContain("Priced per program, per startup, per evaluation.");
    expect(html).toContain("Per program, per startup, per evaluation");
    expect(html).toContain(">On request<");
    expect(html).toMatch(/<a [^>]*href="\/demo"[^>]*>Contact us/);
    // No price is invented.
    expect(html).not.toMatch(/[€$₹£]\s?\d|\b(EUR|USD|INR|SEK)\b/);
  });

  it("shows the Midline rule, the free credit for the first 5 startups, and the existing list of what is included", () => {
    const html = render(BEFORE);
    expect(html).toContain(SITE.pricing.midlineRule);
    expect(html).toContain(SITE.pricing.freeStartups);
    for (const item of SITE.pricing.included) expect(html).toContain(item);
  });

  it("shows the launch offer with its date before 1 April 2027", () => {
    expect(render(BEFORE)).toContain(`<li data-offer="launch">Launch offer: 50% off until 31 March 2027.</li>`);
  });

  it("hides the launch offer automatically from 1 April 2027, and keeps everything else", () => {
    const html = render(AFTER);
    expect(html).not.toContain("Launch offer");
    expect(html).not.toContain("50%");
    expect(html).toContain(SITE.pricing.freeStartups);
    expect(html).toContain(">On request<");
  });

  it("keeps the Emerging Markets Edition and the assessment service off the page", () => {
    const html = render(BEFORE);
    expect(html).not.toContain("Emerging Markets Edition");
    expect(html).not.toContain("Assessment as a service");
  });
});
