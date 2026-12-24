import type { PSide } from "./p-place";
import type { PPoseName } from "./p-poses";

/**
 * P's beats: one per section P comments on, in page order. A section is marked with
 * data-p-beat="<id>" in its page; everything else is found inside it.
 *
 * Between two beats P walks, scrubbed by the scroll, from one spot to the next. On arrival P stops,
 * blinks, hops once, looks at the anchor, points at it and says the line (the mouth moves while the
 * page scrolls on). P stands beside the anchor or on its top edge, never over the boxes listed in
 * `avoid` (nor the anchor itself, the site header or the back-to-top button); see p-place.ts.
 *
 * Every line is decorative: the bubble is aria-hidden, and the page says everything P says in its
 * own words. Keep lines short and plain (at most 70 characters), and keep stage wording to "nine
 * stages" and the three group names.
 *
 * To add a beat: mark its section with data-p-beat, then add an entry here with the anchor and side.
 */
export interface PBeat {
  /** The section's data-p-beat value. */
  id: string;
  /** The page the beat belongs to. */
  path: string;
  /** What P goes to: a selector inside the section ("" for the section itself). */
  anchor: string;
  /** Where P stands: left or right of the anchor, or on its top edge. Other sides are tried if this has no room. */
  side: PSide;
  /** Boxes inside the section P must never cover: its text, buttons and pictures. */
  avoid: readonly string[];
  line: string;
  /**
   * Where the section's top is on screen when P arrives, as a fraction of the screen's height (0 is
   * the top). A section that pins (the climb) is arrived at when its pin starts, whatever this says.
   */
  arrive?: number;
  /** A pose instead of pointing at the anchor. */
  pose?: PPoseName;
  /** A wave of the arm on arrival. */
  wave?: boolean;
}

export const P_BEATS: readonly PBeat[] = [
  {
    id: "hero",
    path: "/",
    // P stands on the top edge of the cohort grid, right of the buttons and below the text. The
    // heading, the lede and each button are avoided one by one: their wrapper spans the full width.
    anchor: ".page-shell > div:last-child",
    side: "top",
    avoid: ["h1", ".lede", ".page-shell > div:first-child a"],
    line: "Hi, I'm P. Scroll, and I'll show you around.",
    arrive: 1,
    wave: true,
  },
  {
    id: "climb",
    path: "/",
    // While the climb is pinned P stays clear of its text column and its scene: on wide screens there
    // is usually room only below the text column (the fallback "below" in p-place.ts).
    anchor: ".page-shell > div:first-child",
    side: "left",
    avoid: [".page-shell > div:first-child", ".climb-scene"],
    line: "Nine stages in three groups. Watch the ball climb.",
    arrive: 0.55,
  },
  {
    id: "problem",
    path: "/",
    anchor: ".page-shell > div:first-child",
    side: "right",
    avoid: [".page-shell > div:first-child", ".page-shell > div:last-child"],
    line: "Sound familiar?",
    arrive: 0.55,
  },
];

/** The beats of one page, in order. */
export const beatsFor = (path: string) => P_BEATS.filter((beat) => beat.path === path);

/** The selector of a beat's section. */
export const beatSection = (beat: PBeat) => `[data-p-beat="${beat.id}"]`;

/** The longest line P may say. */
export const P_LINE_MAX = 70;
