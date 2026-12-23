/**
 * The data notice and consent choices founders see at first sign-in.
 *
 * LEGAL: every string marked // [LEGAL] is placeholder wording that Merstra's lawyer will replace.
 * While LEGAL_TEXT_PENDING is true, development builds outline the text as pending (production
 * shows it plainly, like the site's other [CONFIRM] items).
 *
 * VERSIONS: each part has its own version, stored with the person's answer.
 * - Change the notice (title, intro, sections, essential, age confirmation): bump NOTICE_VERSION.
 *   Everyone sees the notice again; their research and marketing choices are kept.
 * - AGE: the notice can only be accepted with the age box ticked, so a stored notice version of
 *   "2026-12-age18" or later also records that the person confirmed they are 18 or older. Keep the
 *   age line in every later notice version.
 * - RESEARCH: not asked any more. Research use is decided by the program, not by each founder
 *   (decided 22 Dec 2026); founders see CONSENT.programResearch instead. The research text and
 *   RESEARCH_VERSION stay, so answers given earlier can still be read against their text.
 * - MARKETING: asked only while SHOW_MARKETING_CHOICE is true. Change the marketing text: bump
 *   MARKETING_VERSION; only that choice is asked again, unticked.
 * src/content/consent.test.ts fails when a text changes without its version: update the
 * fingerprint there in the same change.
 */

/** True until the lawyer's final wording is in. Drives the development-only "pending" outline. */
export const LEGAL_TEXT_PENDING = true;

/**
 * Version of the data notice: title, intro, sections, the essential purpose and the age
 * confirmation. "-age18" marks the first version accepted together with the age confirmation;
 * everyone who accepted "2026-12" sees the notice once more and confirms their age.
 */
export const NOTICE_VERSION = "2026-12-age18";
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
  // [LEGAL]
  title: "Before you start",
  // [LEGAL]
  intro: "PAVE records where your venture stands and the evidence behind it. Here is what that means for your data.",
  sections: [
    {
      // [LEGAL]
      heading: "What is collected",
      // [LEGAL]
      body: "Your answers to the assessment questions, any detail you write, the files and links you attach as evidence, and your name and email address.",
    },
    {
      // [LEGAL]
      heading: "Who sees it",
      // [LEGAL]
      body: "The managers and administrators of the program you are enrolled in, your co-founders on the same startup, and Merstra staff who run the platform. Other startups and other organisations cannot see it.",
    },
    {
      // [LEGAL]
      heading: "How long it is kept",
      // [LEGAL]
      body: "Until you or your program ask for it to be deleted. You can ask your program manager for a copy of everything held about your startup, or for it to be deleted.",
    },
  ],
  /** Research use is agreed by the program, so it is a notice, not a choice. */
  programResearch: {
    // [LEGAL]
    label: "Research use",
    // [LEGAL]
    body: "Your program has agreed that anonymised results are used for Merstra's research.",
  },
  /** Required with the notice: the continue button stays disabled until it is ticked. */
  // [LEGAL] Lawyer to approve.
  ageConfirmation: "I confirm that I am 18 years or older.",
  purposes: {
    /** Required: no checkbox. Continuing records that the notice was shown. */
    essential: {
      // [LEGAL]
      label: "Running your assessment",
      // [LEGAL]
      body: "PAVE needs this data to run your assessment and show it to the people above. This is required to use PAVE. If you do not want it, sign out and tell your program manager.",
    },
    /** No longer asked (the program decides). Kept with RESEARCH_VERSION for earlier answers. */
    research: {
      // [LEGAL]
      label: "Allow anonymised research use",
      // [LEGAL]
      body: "Merstra may study patterns across many ventures to improve the framework. If you agree, your scores are included with your startup's name, your name and your evidence removed. This is optional and does not affect your assessment.",
    },
    /**
     * Optional, unticked; asked only while SHOW_MARKETING_CHOICE is true. Declining keeps full
     * access. Nothing is sent yet: any future sender must check it.
     */
    marketing: {
      // [LEGAL]
      label: "Send me news about PAVE and Merstra",
      // [LEGAL]
      body: "Occasional emails about new PAVE features and Merstra programs. This is optional and does not affect your assessment or the emails about it.",
    },
    /** Not asked: the product does not use analytics. Switch on only once it does, with its own version. */
    analytics: {
      shown: false,
      // [LEGAL]
      label: "Usage analytics",
      // [LEGAL]
      body: "Anonymous measurements of how PAVE is used, to improve it.",
    },
  },
  // [LEGAL]
  optionalHeading: "Optional",
  // [LEGAL]
  accept: "Continue",
  // [LEGAL]
  decline: "Not now, sign out",
};

/**
 * The notice line on the public privacy request form (/privacy-request). It points to the Privacy
 * Policy and makes no promise of its own. Change it -> bump PRIVACY_REQUEST_NOTICE_VERSION in
 * supabase/functions/_shared/privacy-request.ts (stored with each request).
 */
export const PRIVACY_REQUEST = {
  // [LEGAL]
  noticeBefore: "How Merstra handles what you send on this form is set out in our",
  // [LEGAL]
  noticeLink: "Privacy Policy",
};
