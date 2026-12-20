/**
 * Results from the cohort PAVE was tested on, for the home page's "In practice" section.
 * Not to be published until the program has given written permission to be named and to publish
 * these figures. Pages use this module only behind SHOW_COHORT_RESULTS (src/site/config.ts); while
 * that is false the bundler drops it, and scripts/check-bundle.sh fails the build check if any of
 * this text reaches dist/. Keep this file free of side effects so it can be dropped.
 */

export const COHORT_EYEBROW = "In practice";
export const COHORT_TITLE = "Tested on a live cohort before it became a product.";

/** Shown in development only (the Pending marker), until the permission is on file. */
export const COHORT_PERMISSION_NOTE = "IPTIF's written permission to be named and to publish these figures";

/** The lede: naming the program needs the same permission (SITE.iptifNamed). */
export const COHORT_LEDE_NAMED = "In the IPTIF EIR 2026 program, nine startups were assessed at the start and at the end.";
export const COHORT_LEDE_UNNAMED =
  "In a technology incubation program at a national institute, nine startups were assessed at the start and at the end.";

export const COHORT_RESULTS = [
  { value: "2.61 → 3.39", label: "Average stage across the cohort" },
  { value: "31 of 54", label: "Dimension scores advanced" },
  { value: "8 of 9", label: "Startups advanced on Customer, the largest move" },
  { value: "0", label: "Dimensions that declined for any startup" },
] as const;
