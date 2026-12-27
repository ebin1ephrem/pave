/**
 * When each part of the dots' passage plays, from the climb's last frame to the roadmap's model. No DOM.
 * Shared by the scroll timelines (src/site/motion/problem-motion.tsx) and the drawing (dot-bridge-geometry.ts).
 *
 * Four scrubbed parts, one after another, each clamped outside its own stretch of the page:
 * - `a`, 0 to 1: from the end of the climb's pin to the start of the problem section's;
 * - `beat`, 0 to 3: the problem section's pin;
 * - `b`, 0 to 1: from the end of that pin to the start of the roadmap's;
 * - `c`, 0 to 1: the first part of the roadmap's pin, while its cells rise one by one.
 */
import { TIMES, TOTAL, revealAt } from "./roadmap-geometry";

export interface Passage {
  a: number;
  beat: number;
  b: number;
  c: number;
}
export const START: Passage = { a: 0, beat: 0, b: 0, c: 0 };
export const BEATS = 3;

const clamp = (n: number) => Math.min(1, Math.max(0, n));
const smooth = (n: number) => clamp(n) ** 2 * (3 - 2 * clamp(n));

/** A window: dots set off one after another over `stagger`, each taking `each`. */
export interface Window {
  from: number;
  stagger: number;
  each: number;
}
export const endOf = (w: Window) => w.from + w.stagger + w.each;
/** How far a dot has come through a window, 0 to 1. The very end is every dot in place, whatever the rounding. */
export const through = (w: Window, at: number, stagger: number) => (at >= endOf(w) - 1e-9 ? 1 : smooth((at - w.from - w.stagger * stagger) / w.each));

/** Hand-over A (in `a`): the solid staircase fades as the dots on its faces show; then each dot changes
 *  colour, comes loose into the haze, and gathers into scene 1. */
export const SWAP = { from: 0, to: 0.12, dots: 0.03 } as const;
export const COLOUR: Window = { from: 0.14, stagger: 0.2, each: 0.2 };
export const LEAVE: Window = { from: 0.14, stagger: 0.14, each: 0.32 };
export const GATHER: Window = { from: 0.42, stagger: 0.16, each: 0.36 };

/** Hand-over B (in `b`): the pile loosens and gathers into the roadmap's cells, which then hold until its pin. */
export const SCATTER: Window = { from: 0.02, stagger: 0.12, each: 0.3 };
export const SETTLE: Window = { from: 0.22, stagger: 0.16, each: 0.42 };

/** The roadmap's own time (timeline units) that `c` covers: until its last cell has risen and the last dots
 *  have gone, before its camera first moves. */
export const MODEL_UNITS = 2.35;
/** ...as a share of the roadmap's pin. */
export const MODEL_SHARE = MODEL_UNITS / TOTAL;
/** A cell's dots around the moment its solid one starts to rise (units): they swell, then fade. */
export const FILL = { before: 0.16, duration: 0.3 } as const;
export const FADE = { after: 0.1, duration: 0.2 } as const;
export const fillAt = (c: number, slot: number) => clamp((c * MODEL_UNITS - revealAt(slot) + FILL.before) / FILL.duration);
export const fadeAt = (c: number, slot: number) => clamp((c * MODEL_UNITS - revealAt(slot) - FADE.after) / FADE.duration);
/** The last solid cell stands. */
export const MODEL_READY = revealAt(6) + TIMES.cellsRise.duration;

/** Whether there is anything to draw: nothing before the climb's pin ends or once the model has taken over. */
export const inRange = ({ a, c }: Passage) => a > 0 && c < 1;
