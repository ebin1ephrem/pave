/**
 * Results from the cohort PAVE was tested on, for the home page's "In practice" section.
 * The program has given written permission to be named and to publish these figures. Pages use
 * this module only behind SHOW_COHORT_RESULTS (src/site/config.ts); if that is set back to false
 * the bundler drops it, and scripts/check-bundle.sh fails the build check if any of this text
 * reaches dist/. Keep this file free of side effects so it can be dropped.
 */

export const COHORT_EYEBROW = "In practice";
export const COHORT_TITLE = "Tested on a live cohort before it became a product.";

/** The lede: naming the program needs the same permission (SITE.iptifNamed). */
export const COHORT_LEDE_NAMED = "In the IPTIF EIR 2026 program, nine startups were assessed at the start and at the end.";
export const COHORT_LEDE_UNNAMED =
  "In a technology incubation program at a national institute, nine startups were assessed at the start and at the end.";

/** Where the figures come from, shown under them. */
export const COHORT_SOURCE = "IPTIF EIR 2026 program, IIT Palakkad, nine startups, Benchmark to Endline.";

export const COHORT_RESULTS = [
  { value: "2.61 → 3.39", label: "Average stage across the cohort" },
  { value: "31 of 54", label: "Dimension scores advanced" },
  { value: "8 of 9", label: "Startups advanced on Customer, the largest move" },
  { value: "0", label: "Dimensions that declined for any startup" },
] as const;
