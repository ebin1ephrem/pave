import type { DimensionCode } from "../../../framework/schema";

/**
 * The cohort grid in the home page's "In practice" section: each startup's stage in each dimension, at
 * Benchmark and at Endline.
 *
 * PLACEHOLDER. These are not the program's own scores: they are made up so that their totals match the
 * four figures shown under the grid (src/site/cohort-results-content.ts), which are the real ones. While
 * COHORT_GRID_IS_SAMPLE is true the grid carries the "Sample data" chip. To use the real table, replace the
 * rows and set the constant to false: cohort-grid-data.test.ts works the four figures out from whatever
 * is here and compares them with the page's.
 *
 * Used only behind SHOW_COHORT_RESULTS. Keep this file free of side effects so it can be dropped.
 */
export const COHORT_GRID_IS_SAMPLE: boolean = true;

/** The order of the numbers in each row below. */
export const COHORT_GRID_COLUMNS: readonly DimensionCode[] = ["CUS", "PRD", "BIZ", "MOT", "TEA", "CAP"];

export interface CohortGridRow {
  name: string;
  benchmark: readonly number[];
  endline: readonly number[];
}

export const COHORT_GRID: readonly CohortGridRow[] = [
  { name: "Startup A", benchmark: [3, 3, 3, 2, 3, 2], endline: [5, 4, 4, 2, 3, 3] },
  { name: "Startup B", benchmark: [2, 3, 2, 2, 3, 2], endline: [4, 3, 3, 2, 4, 2] },
  { name: "Startup C", benchmark: [3, 4, 3, 3, 3, 3], endline: [4, 5, 3, 4, 3, 5] },
  { name: "Startup D", benchmark: [2, 2, 2, 2, 3, 2], endline: [4, 4, 2, 2, 4, 2] },
  { name: "Startup E", benchmark: [3, 3, 3, 2, 4, 3], endline: [5, 3, 4, 4, 4, 4] },
  { name: "Startup F", benchmark: [2, 3, 2, 2, 3, 2], endline: [4, 3, 4, 2, 4, 2] },
  { name: "Startup G", benchmark: [2, 3, 2, 1, 3, 2], endline: [4, 4, 2, 1, 3, 3] },
  { name: "Startup H", benchmark: [4, 4, 3, 3, 4, 3], endline: [5, 4, 4, 4, 6, 3] },
  { name: "Startup I", benchmark: [2, 3, 2, 2, 2, 2], endline: [2, 4, 2, 2, 3, 3] },
];
