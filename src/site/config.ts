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
   * The one public address, for general questions, partnerships and privacy requests: the footer,
   * the demo page, the demo form's error message and the signed-in Privacy page.
   * This is the only place in the site source where the address may be written. null hides it.
   */
  contactEmail: "hello@getpave.si" as string | null,
  /**
   * Partnerships and research inbox. null falls back to contactEmail (hello@getpave.si), the one
   * public address; set it only if partnerships ever get an address of their own.
   */
  partnershipsEmail: null as string | null,
  /**
   * Privacy contact, for data copies, deletion and other privacy requests. Shown as an address only;
   * if the people behind it are ever named in public, it is only as "PAVE privacy team".
   */
  privacyEmail: "hello@getpave.si" as string | null,

  /** Confirmed: the two offices, one entry each (shown with <Offices>). */
  offices: ["Kochi, India", "Stockholm, Sweden"] as readonly string[],
  officesConfirmed: true,

  /** Confirmed: IPTIF's written permission to be named and to publish the figures. */
  iptifNamed: true,

  /** Confirmed: demo length in minutes. */
  demoMinutes: 30,
  demoMinutesConfirmed: true,

  /** Confirmed: reply time for demo requests. */
  responseTime: "two working days",
  responseTimeConfirmed: true,

  /**
   * Pricing is per program, per startup and per evaluation (one startup in one program). The final
   * price is on request: no figure is published. Do not put a figure here until Merstra confirms it;
   * null renders "On request".
   */
  pricing: {
    /** Price of one evaluation, as it should read on the page. null renders "On request" (decided). */
    perEvaluation: null as string | null,

    /** Confirmed: which checkpoints a program gets, by its length. */
    midlineRule: "Midline is included for programs longer than 5 months. Shorter programs get Benchmark and Endline.",

    /**
     * Confirmed launch offer. Shown until the end of 31 March 2027 in India (IST, the earliest of
     * the two office time zones), then hidden automatically (launchOfferActive in src/site/pricing.ts).
     */
    launchOffer: {
      text: "Launch offer: 50% off until 31 March 2027.",
      /** The first moment the offer is no longer shown: 1 April 2027, 00:00 IST. */
      endsAt: "2027-04-01T00:00:00+05:30",
    },

    /** Confirmed: free startups per program, given as credit. */
    freeStartups: "The first 5 startups in each program are free, as credit.",

    /** What one evaluation includes. */
    included: [
      "Benchmark measurement across the six dimensions, with the written answers and attached proof behind each score",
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
 * (src/site/cohort-results-content.ts). On: the program has given written permission to be named
 * and to publish the figures. A plain constant, fixed at build time; while it is false the bundler
 * drops the figures and scripts/check-bundle.sh checks they are gone.
 */
export const SHOW_COHORT_RESULTS = true;

/**
 * The landing intro: each time the home page is loaded or refreshed, a thread traces the wordmark, which
 * then travels to the header (src/site/motion/intro-boot.ts). Not when coming to the home page from
 * another page of the site, and never under reduced motion.
 */
export const SHOW_INTRO = true;

/**
 * The home page's footer: "who are you", and a profile the visitor can draw (src/site/components/footer-start.tsx).
 * Off until Ebin confirms its words (src/site/data/footer-copy.ts) and its numbers-only stages. A plain constant,
 * fixed at build time, so the bundler drops all of it from the published JavaScript.
 */
export const SHOW_FOOTER_PROFILE = false;

/**
 * The link to the sample profile PDF (src/site/components/sample-profile-link.tsx), which no page uses yet.
 * Off until Ebin confirms its words (src/site/data/sample-profile-copy.ts). A plain constant, fixed at build
 * time, so the bundler drops the link. The PDF is kept in docs/samples/, which is not served; once approved,
 * `npm run publish:sample-profile` copies it into public/. While this is false, scripts/check-bundle.sh fails
 * if the link or any sample profile PDF is in the build.
 */
export const SHOW_SAMPLE_PROFILE = false;

/** Shown in place of held-back scoring rules. */
export const PROOF_ONLY_LINE = "Early stages are answered in writing. Later stages need attached proof that a program manager can open.";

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
