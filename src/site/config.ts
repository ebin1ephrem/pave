/**
 * Every fact on the public site that Merstra still has to confirm or supply.
 *
 * The site copy marks these [CONFIRM] or [TBD]. Each value below is the safe
 * public default: it publishes nothing unconfirmed. In development builds the
 * <Pending> component outlines each one so they are easy to find on the page.
 * Resolve them here, not in the page files.
 */
export const SITE = {
  /**
   * Public contact address: the footer, the demo page and the demo form's error message.
   * This is the only place in the source where the address may be written. null hides it.
   */
  contactEmail: "gangotri@getpave.si" as string | null,
  /** [TBD] Partnerships and research inbox. null falls back to contactEmail. */
  partnershipsEmail: null as string | null,
  /**
   * [TBD] Privacy contact, for data copies and deletion (the signed-in Privacy page). null falls back
   * to contactEmail, but only when that is a role address (privacy@, hello@ and the like), never a
   * person's own mailbox.
   */
  privacyEmail: null as string | null,

  /** [CONFIRM] Addresses to show, one per office (shown with <Offices>). */
  offices: ["Kochi, India", "Stockholm, Sweden"] as readonly string[],
  officesConfirmed: false,

  /** [CONFIRM] IPTIF's written permission to be named and to publish the figures. */
  iptifNamed: false,

  /** [CONFIRM] Demo length in minutes. */
  demoMinutes: 30,
  demoMinutesConfirmed: false,

  /** [CONFIRM] Reply time for demo requests. */
  responseTime: "two working days",
  responseTimeConfirmed: false,

  /**
   * Pricing is per evaluation: one startup in one program, measured at Benchmark and Endline,
   * with the reports. Do not put a figure here until Merstra confirms it; null renders "On request".
   */
  pricing: {
    /** [CONFIRM] Price of one evaluation, as it should read on the page. null renders "On request". */
    perEvaluation: null as string | null,

    /**
     * [ASK] PLACEHOLDER, NOT SHOWN ON THE SITE: whether Midline is included in one evaluation.
     * null = not decided. No visible copy says either way until this is answered.
     */
    midlineIncluded: null as boolean | null,

    /** [CONFIRM] What one evaluation includes. Do not mention Midline here until midlineIncluded is decided. */
    included: [
      "Benchmark measurement across the six dimensions, with the evidence behind each score",
      "Endline measurement and the change from Benchmark to Endline",
      "A Venture Progression Profile report for the startup",
      "Evidence review and the program dashboard for managers",
      "The startup's place in the cohort summary report",
    ] as readonly string[],

    /** [CONFIRM] Pilot terms. Wording only; no price or length is promised. */
    pilotNote: "Starting with a pilot? Tell us about your cohort and we will propose a pilot scope with you.",

    /**
     * [CONFIRM] Volume bands, in evaluations per year. PLACEHOLDERS: every bound and price is null
     * until confirmed. A band shows on the page only once its lower bound is set; a band without a
     * price reads "On request".
     */
    volumeBands: [
      { from: null as number | null, to: null as number | null, price: null as string | null },
      { from: null as number | null, to: null as number | null, price: null as string | null },
      { from: null as number | null, to: null as number | null, price: null as string | null },
    ],
  },

  /** [CONFIRM] Whether the Emerging Markets Edition launches with v1. */
  showEmergingMarkets: false,
  /** [CONFIRM] Assessment as a service offer and price. */
  showAssessmentService: false,

  /** [TBD] One-page framework overview PDF. null hides the download button. */
  frameworkPdfUrl: null as string | null,

  /** [TBD] Sign-in link validity in minutes. */
  signInLinkMinutes: null as number | null,
} as const;

/**
 * Full stage detail on the public site: stage statements, typical evidence and scoring rules
 * (src/site/stage-detail-content.ts). Held back until the framework text has had an independent
 * IP review; set to true afterwards. A plain constant, fixed at build time, so the bundler drops
 * the held-back text from the published JavaScript. scripts/check-bundle.sh checks it is gone.
 */
export const SHOW_STAGE_DETAIL = false;

/**
 * The home page's "In practice" section: results from the cohort PAVE was tested on
 * (src/site/cohort-results-content.ts). Off until the program has given written permission to
 * publish the figures; set to true afterwards (and SITE.iptifNamed if it may also be named). A plain
 * constant, fixed at build time, so the bundler drops the figures from the published JavaScript.
 * scripts/check-bundle.sh checks they are gone.
 */
export const SHOW_COHORT_RESULTS = false;

/** Shown in place of held-back scoring rules. */
export const PROOF_ONLY_LINE = "Higher stages need proof a program manager can open.";

export const contactFor = (kind: "general" | "partnerships") =>
  kind === "partnerships" ? (SITE.partnershipsEmail ?? SITE.contactEmail) : SITE.contactEmail;

/** Local parts of shared role mailboxes. Anything else is treated as a person's own address. */
const ROLE_MAILBOXES = new Set(["privacy", "dpo", "data", "legal", "hello", "info", "contact", "support", "help", "team", "office", "enquiries", "inquiries", "admin", "pave", "merstra"]);

/** True for a shared role mailbox such as privacy@ or hello@; false for a person's own address. */
export const isRoleAddress = (email: string | null | undefined): boolean => {
  const local = email?.trim().toLowerCase().split("@")[0];
  return !!local && email!.includes("@") && ROLE_MAILBOXES.has(local);
};

/**
 * Where to write to download or delete your data: SITE.privacyEmail, else the public contact
 * address when it is a role mailbox, else null (a person's own address is never shown for this).
 */
export const privacyContact = (email: string | null = SITE.privacyEmail, fallback: string | null = contactFor("general")): string | null => {
  if (email?.trim()) return email.trim();
  return fallback && isRoleAddress(fallback) ? fallback.trim() : null;
};

/** "Email us at x." for the end of a plain-text message, or "" when no address is configured. */
export const emailUsSentence = (): string => {
  const email = contactFor("general");
  return email ? `Email us at ${email}.` : "";
};
