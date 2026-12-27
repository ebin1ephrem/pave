/**
 * The data notice and consent choices founders see at first sign-in.
 *
 * WORDING: final (24 Dec 2026). It says only what the Privacy Policy says
 * (src/site/legal-content.ts); change both together.
 *
 * VERSIONS: each part has its own version, stored with the person's answer.
 * - Change the notice (title, intro, sections, essential, age confirmation): bump NOTICE_VERSION.
 *   Everyone sees the notice again; their research and marketing choices are kept.
 * - AGE: the notice can only be accepted with the age box ticked, so a stored notice version of
 *   "2026-12-age18", or any notice version issued after it ("2026-12-24"), also records that the
 *   person confirmed they are 18 or older. Keep the age line in every later notice version. The
 *   versions are labels, not dates to sort: "2026-12-24" sorts before "2026-12-age18" as text.
 * - RESEARCH: not asked any more. Research use is decided by the program, not by each founder
 *   (decided 22 Dec 2026); founders see CONSENT.programResearch instead. The research text and
 *   RESEARCH_VERSION stay, so answers given earlier can still be read against their text.
 * - MARKETING: asked only while SHOW_MARKETING_CHOICE is true. Change the marketing text: bump
 *   MARKETING_VERSION; only that choice is asked again, unticked.
 * src/content/consent.test.ts fails when a text changes without its version: update the
 * fingerprint there in the same change.
 */

/**
 * Version of the data notice: title, intro, sections, the essential purpose and the age
 * confirmation. "2026-12-age18" was the first version accepted together with the age confirmation;
 * "2026-12-24" brings the wording in line with the final Privacy Policy, so everyone sees the
 * notice once more.
 */
export const NOTICE_VERSION = "2026-12-24";
/** Version of the research choice. Unchanged text since 2026-11, so earlier answers still count. */
export const RESEARCH_VERSION = "2026-11";
/** Version of the marketing choice. */
export const MARKETING_VERSION = "2026-12";

/**
 * The marketing choice (news emails) is hidden everywhere until a newsletter exists: on the
 * consent screen and on the Privacy page. Turn it back on here, in this one place.
 */
export const SHOW_MARKETING_CHOICE = false;

export const CONSENT = {
  title: "Before you start",
  intro: "PAVE stores your answers, the evidence you add and your results. Here is what that means for your data.",
  sections: [
    {
      heading: "What is collected",
      body: "Your name, work email and role; your answers, evidence links and files, scores, comments, reviews and 90-day plans; and your notice and consent history, including your confirmation that you are 18 or older.",
    },
    {
      heading: "Who sees it",
      body: "Co-founders of the same startup can see the startup’s answers, evidence and results. Program managers see the answers of the startups in their program. Customer admins see their own organisation. Merstra admins can open any startup, and each time is logged with a reason. We do not sell personal data.",
    },
    {
      heading: "How long it is kept",
      body: "Your answers and evidence are kept until deletion is requested. To download your own data, open Account, Privacy. To ask for deletion, use the privacy request form; Merstra replies within 14 days.",
    },
  ],
  /** Research use is agreed by the program, so it is a notice, not a choice. */
  programResearch: {
    label: "Research use",
    body: "Your program has agreed that anonymised results are used for Merstra's research. Before research use we remove names and details that identify a startup or a person, and we publish only combined figures for groups of at least 5 startups.",
  },
  /** Required with the notice: the continue button stays disabled until it is ticked. */
  ageConfirmation: "I confirm that I am 18 years or older.",
  purposes: {
    /** Required: no checkbox. Continuing records that the notice was shown. */
    essential: {
      label: "Running your assessment",
      body: "PAVE needs this data to run your assessment and show it to the people above. This is required to use PAVE. If you do not want it, sign out and tell your program manager.",
    },
    /** No longer asked (the program decides). Kept with RESEARCH_VERSION for earlier answers. */
    research: {
      label: "Allow anonymised research use",
      body: "Merstra may study patterns across many ventures to improve the framework. If you agree, your scores are included with your startup's name, your name and your evidence removed. This is optional and does not affect your assessment.",
    },
    /**
     * Optional, unticked; asked only while SHOW_MARKETING_CHOICE is true. Declining keeps full
     * access. Nothing is sent yet: any future sender must check it.
     */
    marketing: {
      label: "Send me news about PAVE and Merstra",
      body: "Occasional emails about new PAVE features and Merstra programs. This is optional and does not affect your assessment or the emails about it.",
    },
    /** Not asked: the product does not use analytics. Switch on only once it does, with its own version. */
    analytics: {
      shown: false,
      label: "Usage analytics",
      body: "Anonymous measurements of how PAVE is used, to improve it.",
    },
  },
  optionalHeading: "Optional",
  accept: "Continue",
  decline: "Not now, sign out",
};

/**
 * The notice line on the public privacy request form (/privacy-request). It points to the Privacy
 * Policy and makes no promise of its own. Change it -> bump PRIVACY_REQUEST_NOTICE_VERSION in
 * supabase/functions/_shared/privacy-request.ts (stored with each request).
 */
export const PRIVACY_REQUEST = {
  noticeBefore: "How Merstra handles what you send on this form is set out in our",
  noticeLink: "Privacy Policy",
};
