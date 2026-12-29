import { PageHero } from "@/site/components/page-hero";
import { Section, usePageMeta } from "@/site/components/primitives";
import { SITE } from "@/site/config";

/** The date of this statement. Change it whenever the statement is reviewed. */
export const STATEMENT_DATE = "23 December 2026";
/** Where to report an accessibility problem: the site's contact address (src/site/config.ts). */
export const ACCESSIBILITY_EMAIL = SITE.contactEmail ?? SITE.privacyEmail;
export const REPLY_DAYS = 14;

/** What was checked. Manual screen-reader testing has not been done, so it is not listed. */
export const CHECKED = [
  "Automated checks with axe on 21 page states: every public page, the sign-in page and the page-not-found page, with the cookie banner open and at mobile width.",
  "Keyboard use: reviewed in the code (focus order, visible focus, and dialogs that keep focus inside and close with Escape). A full manual check with a keyboard and with screen readers is planned.",
  "Colour contrast: text, form fields and controls were measured against WCAG 2.2 AA.",
] as const;

/** Problems we know about and have not fixed yet (from the December 2026 audit). */
export const KNOWN_LIMITS = [
  "The PDF reports still use older colours. Some of their light grey and amber text is below the contrast we aim for. They are being updated.",
  "Some page changes do not move keyboard focus to the new page yet, so a screen reader may not announce that the page changed.",
  "When a program manager previews a PDF file a founder uploaded, the viewer's own controls come from the browser, not from PAVE, and are outside our control.",
  "On a phone, the public site's menu does not yet close with the Escape key, and focus does not move into it when it opens.",
  "Inside the app there is no \"Skip to content\" link yet, and some inline confirmations on the manager screens do not move focus.",
  "Some required form fields are marked only with an asterisk.",
] as const;

export default function Accessibility() {
  usePageMeta("/accessibility");

  return (
    <>
      <PageHero band="legal" eyebrow="Accessibility" title="Accessibility statement" />
      <Section>
        <div className="grid max-w-[64ch] gap-10 text-[16px] leading-relaxed">
          <section aria-labelledby="a11y-aim">
            <h2 id="a11y-aim" className="text-[22px] font-medium tracking-[-0.02em]">Our aim</h2>
            <p className="mt-3">
              PAVE aims to meet the Web Content Accessibility Guidelines (WCAG) 2.2 at level AA, on this website and inside the
              app. We do not meet it everywhere yet. The problems we know about are listed below.
            </p>
          </section>

          <section aria-labelledby="a11y-checked">
            <h2 id="a11y-checked" className="text-[22px] font-medium tracking-[-0.02em]">What we checked</h2>
            <ul className="mt-3 grid list-disc gap-2 pl-5">
              {CHECKED.map((c) => <li key={c}>{c}</li>)}
            </ul>
            <p className="mt-3 text-muted">The signed-in app was reviewed by reading its code, because automated checks cannot sign in.</p>
          </section>

          <section aria-labelledby="a11y-limits">
            <h2 id="a11y-limits" className="text-[22px] font-medium tracking-[-0.02em]">Known limits</h2>
            <ul className="mt-3 grid list-disc gap-2 pl-5">
              {KNOWN_LIMITS.map((l) => <li key={l}>{l}</li>)}
            </ul>
          </section>

          <section aria-labelledby="a11y-report">
            <h2 id="a11y-report" className="text-[22px] font-medium tracking-[-0.02em]">Report a problem</h2>
            <p className="mt-3">
              If something on this site or in the app is hard to use, email{" "}
              {ACCESSIBILITY_EMAIL ? (
                <a href={`mailto:${ACCESSIBILITY_EMAIL}`} className="underline underline-offset-2">{ACCESSIBILITY_EMAIL}</a>
              ) : (
                "the Merstra team"
              )}
              . Say which page and what happened. We aim to reply within {REPLY_DAYS} days.
            </p>
          </section>

          <p className="text-[14px] text-muted">This statement was written on {STATEMENT_DATE}.</p>
        </div>
      </Section>
    </>
  );
}
