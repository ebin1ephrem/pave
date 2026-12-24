import type { PLookName, PPoseName } from "./p-poses";

/**
 * P's beats: one per section P comments on, in page order. Each is applied when its section enters
 * (scrolling down) or enters back (scrolling up): P blinks, hops, turns to the pose and the look, and
 * the bubble crossfades to the line. While the talk range is scrolled through, P's mouth moves with
 * the words (scrubbed: it stops when the scrolling stops).
 *
 * Every line is decorative: the bubble is aria-hidden, and the page says everything P says in its
 * own words. Keep lines short and plain (at most 70 characters), and keep stage wording to "nine
 * stages" and the three group names.
 *
 * To add a beat: add an entry here with the path of its page and a selector for its section.
 * Selectors use the sections' existing markup, so no section needs changing.
 */
export interface PBeat {
  id: string;
  /** The page the beat belongs to. */
  path: string;
  /** The section, found with document.querySelector once the page is shown. */
  selector: string;
  pose: PPoseName;
  look: PLookName;
  line: string;
  /** When the beat applies (ScrollTrigger start and end). Defaults: "top 60%" to "bottom 60%". */
  start?: string;
  end?: string;
  /** The scroll range the line is said over. Defaults: "top 75%" to "top 25%". */
  talk?: { start: string; end: string };
  /** A wave of the arm when the beat starts. */
  wave?: boolean;
}

const CLIMB = 'section[aria-labelledby="climb-heading"]';

export const P_BEATS: readonly PBeat[] = [
  {
    id: "hero",
    path: "/",
    // The home page's hero is the first header inside main (the site header is outside main).
    selector: "#main header",
    pose: "wave",
    look: "up-left",
    line: "Hi, I'm P. Scroll, and I'll show you around.",
    start: "top bottom",
    talk: { start: "top top", end: "+=360" },
    wave: true,
  },
  {
    id: "climb",
    path: "/",
    selector: CLIMB,
    pose: "point-up",
    look: "up-left",
    line: "Nine stages in three groups. Watch the ball climb.",
  },
  {
    id: "problem",
    path: "/",
    // The problem section follows the climb and the stat strip.
    selector: `${CLIMB} + div + section`,
    pose: "thinking",
    look: "up-left",
    line: "Sound familiar?",
  },
];

/** The beats of one page, in order. */
export const beatsFor = (path: string) => P_BEATS.filter((beat) => beat.path === path);

/** The longest line P may say. */
export const P_LINE_MAX = 70;
