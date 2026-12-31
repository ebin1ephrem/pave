/**
 * Every new word on the public pages other than the home page (Product, Framework, Who it's for and Pricing), and
 * nowhere else. All of them are placeholders: pending Ebin. Everything else on those pages is as it was.
 */

/** What the three pictures on the Product page show, for people who cannot see them (src/site/components/screens.tsx). */
export const SCREEN_ALT = {
  cohort: "The cohort page in PAVE, with sample data: how many startups have submitted, the average stage, and a table of startups by dimension.", // pending Ebin
  startup: "One startup's page in PAVE, with sample data: its status, average stage, bottleneck and number of overrides.", // pending Ebin
  profile: "A page of a sample Venture Progression Profile with fictional data: the six dimensions, each with its stage on a row of nine.", // pending Ebin
} as const;
