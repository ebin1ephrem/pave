/**
 * When each part of the home page's ending plays, and the shapes its closing card passes through. No DOM.
 * Shared by the scroll timelines (src/site/motion/closing-motion.tsx) and the drawing of the dots
 * (src/site/motion/closing-dots.ts).
 *
 * Sparse dots behind the questions gather into a hexagon; it becomes solid and opens into the closing card;
 * the card is held; it breaks into dots; the view goes into one of them until the window is ink, and the footer,
 * in the same ink, scrolls in.
 */

/** What the timelines move and the dots' drawing reads. Every value runs from 0 to 1. */
export interface ClosingValues {
  /** The questions' way up the window: from their first line at its foot to the closing stage at its top. */
  ride: number;
  /** The dots behind the questions come in... */
  show: number;
  /** ...gather into the hexagon... */
  gather: number;
  /** ...swell until it is solid... */
  merge: number;
  /** ...and give way to the solid card under the same outline. */
  gone: number;
  /** The card's own dots, still under it: they swell to cover it... */
  swell: number;
  /** ...fly apart... */
  burst: number;
  /** ...and the view goes into one. */
  zoom: number;
}
export const CLOSING_START: ClosingValues = { ride: 0, show: 0, gather: 0, merge: 0, gone: 0, swell: 0, burst: 0, zoom: 0 };

export interface ClosingState extends ClosingValues {
  /** Somewhere in the dots' stretch of the page. */
  active: boolean;
  /** Past it: the window is ink, and nothing moves. */
  full: boolean;
  /** Called when either changes, or the page was measured again. */
  onActive: (() => void) | null;
}
/** One per page: the closing is outside the page's own sections (site-layout.tsx), the layer of dots inside. */
export const closing: ClosingState = { ...CLOSING_START, active: false, full: false, onActive: null };

/** The pinned part, in screens (the reserve is h-[380vh]): [from, to]. */
export const SCREENS = 3.8;
export const PART = {
  merge: [0, 0.2],
  solid: [0.12, 0.2],
  gone: [0.2, 0.24],
  open: [0.24, 1.3],
  words: [1, 1.3],
  held: [1.3, 2],
  wordsOut: [2.02, 2.14],
  swell: [2.02, 2.1],
  fade: [2.1, 2.26],
  burst: [2.12, 3],
  zoom: [2.66, 3.7],
} as const satisfies Record<string, readonly [number, number]>;

/** The card's turn in depth while it opens: at most this much (degrees, px), a third of the way in. */
export const TILT = { x: 30, y: -14, z: -160, peak: 0.34 } as const;
/** How far each layer behind the card falls back at that moment (px). */
export const DEPTHS = [-70, -140, -210] as const;

/** The hexagon's reach (px): centre to corner. */
export const HEX = 150;
/** The card's corners (px), as the closing band's own. */
export const CORNER = 22;
const PER_CORNER = 8;

type Point = readonly [number, number];

/** Where a ray from the middle leaves an upright hexagon of reach `r`. */
function onHexagon(angle: number, r: number): Point {
  const apothem = (r * Math.sqrt(3)) / 2;
  const third = Math.PI / 3;
  // Its sides face 0, 60, 120 degrees and so on.
  const off = angle - Math.round(angle / third) * third;
  const reach = apothem / Math.cos(off);
  return [reach * Math.cos(angle), reach * Math.sin(angle)];
}

/** The hexagon and the card's rounded rectangle, both from the card's top left corner, point for point. */
export function outlines(width: number, height: number, reach = HEX, corner = CORNER): { hexagon: Point[]; card: Point[] } {
  const [w, h] = [width / 2, height / 2];
  const pairs: { angle: number; card: Point }[] = [];
  // Angles as if the card were a square, so the points spread evenly over the hexagon.
  const add = (x: number, y: number) => pairs.push({ angle: Math.atan2(y / h, x / w), card: [x, y] });
  for (const [sx, sy, turn] of [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]] as const)
    for (let i = 0; i < PER_CORNER; i++) {
      const a = ((turn + i / (PER_CORNER - 1)) * Math.PI) / 2;
      add(sx * (w - corner) + corner * Math.cos(a), sy * (h - corner) + corner * Math.sin(a));
    }
  // The hexagon's own corners, which lie on the card's straight sides.
  for (let i = 0; i < 6; i++) {
    const angle = Math.PI / 6 + (i * Math.PI) / 3;
    const [c, s] = [Math.cos(angle), Math.sin(angle)];
    const k = 1 / Math.max(Math.abs(c), Math.abs(s));
    add(c * k * w, s * k * h);
  }
  pairs.sort((a, b) => a.angle - b.angle);
  const place = ([x, y]: Point): Point => [w + x, h + y];
  return { hexagon: pairs.map((p) => place(onHexagon(p.angle, reach))), card: pairs.map((p) => place(p.card)) };
}
/** How far open the card is, 0 (the hexagon) to 1 (the card): the CSS variable the timeline moves. */
export const OPEN = "--closing-open";
/** The clip-path all the way from one outline to the other, by that variable. */
export function morph(from: readonly Point[], to: readonly Point[]): string {
  const mix = (a: number, b: number) => `calc(${a.toFixed(2)}px + ${(b - a).toFixed(2)}px * var(${OPEN}, 0))`;
  return `polygon(${from.map(([x, y], i) => `${mix(x, to[i]![0])} ${mix(y, to[i]![1])}`).join(", ")})`;
}
