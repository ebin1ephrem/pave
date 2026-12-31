/**
 * When each part of the hand-over from the roadmap's profile chart to the cohort grid plays, in hundredths of
 * its scroll: from the end of the roadmap's pin to the end of the grid's. No DOM.
 * Used by src/site/motion/grid-motion.tsx.
 */

/** Where the pinned grid's top sits: clear of the floating site header (--grid-top in the CSS). */
export const GRID_TOP = 88;
/** The extra scroll the grid pins for, in screens (the section's reserve is h-[100vh]). */
export const GRID_SCREENS = 1;
export const TOTAL = 100;

/** A name on the chart contracts into its ball. */
export const MORPH = { at: 0, duration: 2.6 } as const;
/** The balls leave one after another, still low enough on the page for all of them to be in the window... */
export const LEAVE = { from: 2.8, each: 0.5 } as const;
/** ...and arrive one after another, once the grid is pinned. */
export const LAND = { from: 58, each: 4.4 } as const;
/** The ball goes into its column's name. */
export const SETTLE = { duration: 3 } as const;
/** Then the whole grid, frame and cells as one. */
export const PANEL = { at: 86, duration: 6 } as const;
/** How far a ball's path bows out, in shares of the window's height; one side, then the other. */
export const BOW = [0.2, -0.13, 0.15, -0.2, 0.11, -0.16] as const;

const SEED = 7;

/** The order in which the six arrive: shuffled, the same every time. */
export function arrivals(seed = SEED): number[] {
  const order = [0, 1, 2, 3, 4, 5];
  let n = seed;
  for (let i = order.length - 1; i > 0; i--) {
    n = (n * 1103515245 + 12345) % 2147483648;
    const j = Math.floor((n / 2147483648) * (i + 1));
    [order[i], order[j]] = [order[j]!, order[i]!];
  }
  return order;
}

/** Ball `k` to arrive: when it leaves the chart and when it lands. */
export const flightOf = (k: number) => ({ leave: LEAVE.from + k * LEAVE.each, land: LAND.from + k * LAND.each });
