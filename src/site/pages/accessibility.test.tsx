import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { SITE } from "@/site/config";
import { PUBLIC_PATHS, pageMeta } from "@/site/seo";
import Accessibility, { KNOWN_LIMITS, STATEMENT_DATE } from "./accessibility";

const html = renderToStaticMarkup(
  <MemoryRouter initialEntries={["/accessibility"]}>
    <Accessibility />
  </MemoryRouter>,
);
const text = html.replace(/<[^>]+>/g, " ");

describe("accessibility statement", () => {
  it("renders with exactly one h1", () => {
    expect(html.match(/<h1\b/g)).toHaveLength(1);
    expect(html).toContain("Accessibility statement");
  });

  it("states the aim, what was checked, the known limits and the date", () => {
    expect(text).toContain("WCAG) 2.2 at level AA");
    expect(text).toContain("axe on 21 page states");
    expect(text).toContain("Keyboard use: reviewed in the code");
    expect(text).toContain("A full manual check with a keyboard and with screen readers is planned.");
    expect(text).toContain("Colour contrast");
    for (const l of KNOWN_LIMITS) expect(html).toContain(l.replaceAll('"', "&quot;").replaceAll("'", "&#x27;"));
    expect(KNOWN_LIMITS.join(" ")).toMatch(/PDF reports still use older colours/);
    expect(KNOWN_LIMITS.join(" ")).toMatch(/do not move keyboard focus/);
    expect(KNOWN_LIMITS.join(" ")).toMatch(/viewer's own controls/);
    expect(text).toContain(STATEMENT_DATE);
  });

  it("links to the site's contact address (hello@ at getpave.si, kept only in config) and promises a reply within 14 days", () => {
    expect(SITE.contactEmail).toBe(["hello", "getpave.si"].join("@"));
    expect(html).toContain(`href="mailto:${SITE.contactEmail}"`);
    expect(text).toContain("within 14 days");
  });

  it("never claims manual screen-reader testing", () => {
    expect(text).not.toMatch(/screen[- ]reader (testing|tested|test)|tested with (a )?screen[- ]readers?|NVDA|VoiceOver|JAWS|TalkBack/i);
    // Manual checks are only ever described as planned, never as done.
    expect(text).not.toMatch(/manual(ly)? (check|test)(ed|ing)? (was|were|has been|have been) (done|carried out|completed)|manually tested|tested manually/i);
  });

  it("is a public page: in the routes, the sitemap, the footer and the SEO list", () => {
    expect(PUBLIC_PATHS).toContain("/accessibility");
    expect(pageMeta("/accessibility").noindex).toBeFalsy();
    expect(readFileSync("public/sitemap.xml", "utf8")).toContain("<loc>https://getpave.si/accessibility</loc>");
    expect(readFileSync("src/site/components/site-layout.tsx", "utf8")).toContain('{ to: "/accessibility", label: "Accessibility" }');
    const app = readFileSync("src/App.tsx", "utf8");
    const site = app.slice(app.indexOf("<Route element={<SiteLayout />}>"), app.indexOf('path="/sign-in"'));
    expect(site).toContain('<Route path="/accessibility" element={<Accessibility />} />');
  });
});
