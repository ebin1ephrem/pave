/**
 * When each part of the home page's ending plays, and how its closing card turns in depth. No DOM.
 * Shared by the scroll timelines (src/site/motion/closing-motion.tsx) and the drawing of the dots
 * (src/site/motion/closing-dots.ts).
 *
 * Sparse dots behind the questions gather into the closing card's own shape; the solid card comes in over them,
 * leaning back and settling flat; it is held; it breaks into dots; the view goes into one of them until the
 * window is ink, and the footer, in the same ink, scrolls in.
 */

/** What the timelines move and the dots' drawing reads. Every value runs from 0 to 1. */
export interface ClosingValues {
  /** The questions' way up the window: from their first line at its foot to the closing stage at its top. */
  ride: number;
  /** The dots behind the questions come in... */
  show: number;
  /** ...gather over the card's rectangle... */
  gather: number;
  /** ...swell until they fill it... */
  merge: number;
  /** ...and fade out as the solid card comes in over them. */
  gone: number;
  /** How far the card, and the dots on it, lean back: up to 1 (TILT) and flat again. */
  lean: number;
  /** The card's own dots, still under it: they swell to cover it... */
  swell: number;
  /** ...fly apart... */
  burst: number;
  /** ...and the view goes into one. */
  zoom: number;
}
export const CLOSING_START: ClosingValues = { ride: 0, show: 0, gather: 0, merge: 0, gone: 0, lean: 0, swell: 0, burst: 0, zoom: 0 };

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

/** The pinned part, in screens (the reserve is h-[160vh]): [from, to]. */
export const SCREENS = 1.6;
export const PART = {
  // The crossfade: the dots fill the shape and lean back, the card comes in over them, and both settle flat.
  merge: [0, 0.15],
  lean: [0, 0.12],
  solid: [0.12, 0.23],
  flat: [0.19, 0.44],
  gone: [0.22, 0.34],
  layers: [0.23, 0.44],
  words: [0.44, 0.54],
  held: [0.44, 0.88],
  wordsOut: [0.88, 0.95],
  swell: [0.88, 0.92],
  fade: [0.93, 1.03],
  burst: [0.95, 1.4],
  zoom: [1.14, 1.53],
} as const satisfies Record<string, readonly [number, number]>;

/** The card's lean at its furthest (degrees, px), seen from PERSPECTIVE px away (.closing-place, index.css). */
export const TILT = { x: 30, y: -14, z: -160 } as const;
export const PERSPECTIVE = 1300;
/** How far each layer behind the card falls back while it leans (px). */
export const DEPTHS = [-70, -140, -210] as const;
/** The card's corners (px), as the closing band's own. */
export const CORNER = 22;

const rad = (d: number) => (d * Math.PI) / 180;
/** Where a point of the card, from its middle, is seen at this much lean: as the browser draws the card itself
 *  (translateZ, rotateY, rotateX). `scale` is how much nearer things look there. */
export function leaning(lean: number): (x: number, y: number) => { x: number; y: number; scale: number } {
  const [ax, ay, dz] = [rad(TILT.x * lean), rad(TILT.y * lean), TILT.z * lean];
  const [cx, sx, cy, sy] = [Math.cos(ax), Math.sin(ax), Math.cos(ay), Math.sin(ay)];
  return (x, y) => {
    const back = y * sx;
    const scale = PERSPECTIVE / (PERSPECTIVE - (dz - x * sy + back * cy));
    return { x: (x * cy + back * sy) * scale, y: y * cx * scale, scale };
  };
}
