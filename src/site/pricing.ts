/** Display rules for the pricing page. Figures live in SITE.pricing (src/site/config.ts). */

export const ON_REQUEST = "On request";

export interface VolumeBand {
  from: number | null;
  to: number | null;
  price: string | null;
}

export interface ShownBand {
  range: string;
  price: string;
}

/**
 * Whether the launch offer is still shown: true before `endsAt`, false from then on (and for a date
 * that cannot be read). Checked in the visitor's browser each time the page renders, so the offer
 * disappears on its own without a new build.
 */
export function launchOfferActive(endsAt: string, now: Date = new Date()): boolean {
  const end = Date.parse(endsAt);
  return Number.isFinite(end) && now.getTime() < end;
}

/** A configured price, or "On request" while none is set. */
export function priceLabel(value: string | null | undefined): string {
  const v = value?.trim();
  return v ? v : ON_REQUEST;
}

/** "1 to 24 evaluations", "100 or more evaluations", "1 evaluation". */
export function bandRange(from: number, to: number | null): string {
  if (to === null) return `${from} or more evaluations`;
  if (to === from) return `${from} evaluation${from === 1 ? "" : "s"}`;
  return `${from} to ${to} evaluations`;
}

/**
 * The bands to show, in order. A band is left out until its lower bound is set, and a band whose
 * upper bound is below its lower bound is treated as unset. Missing prices read "On request".
 */
export function shownBands(bands: readonly VolumeBand[]): ShownBand[] {
  return bands
    .filter((b): b is VolumeBand & { from: number } => Number.isInteger(b.from) && (b.from as number) > 0)
    .filter((b) => b.to === null || (Number.isInteger(b.to) && b.to >= b.from))
    .sort((a, b) => a.from - b.from)
    .map((b) => ({ range: bandRange(b.from, b.to), price: priceLabel(b.price) }));
}
