// Back and Forward on the public site: the page returns to where it was left. The site layout's
// ScrollManager calls this; everything else about scrolling stays as it was.
//
// The browser cannot do this itself here: the home page only gets its full height once its pinned
// sections are set up, a moment after it is drawn. So the layout asks the browser not to try
// (history.scrollRestoration = "manual"), and notes how far each history entry was scrolled when it is left.
//
// The notes are one Map in memory, keyed by the router's key for the history entry. They are never stored
// or sent, and are gone when the tab is closed or refreshed. The position is read once, on leaving a page.

/** How far down each history entry was when it was left (px). */
const places = new Map<string, number>();

export const rememberPlace = (key: string, y: number): void => void places.set(key, y);
export const placeOf = (key: string): number | undefined => places.get(key);
/** For tests: forget everything, as on a fresh page load. */
export const forgetPlaces = (): void => places.clear();

/** Asks the browser to leave the scrolling to us while the public site is shown; hands it back after. */
export function takeOverRestoration(history: Pick<History, "scrollRestoration">): () => void {
  const before = history.scrollRestoration;
  history.scrollRestoration = "manual";
  return () => {
    history.scrollRestoration = before;
  };
}

/** Sections whose stage is pinned while scrolling. */
export const PINNED = ["climb", "problem", "roadmap", "grid", "closing", "screens", "prism", "shapes", "plates"].map((name) => `[data-${name}-mode="pin"]`).join(", ");

interface PageLike {
  fonts?: { status: string };
  querySelector(selector: string): { getAnimations?(): { playState: string }[] } | null;
  querySelectorAll(selector: string): ArrayLike<{ querySelector(selector: string): unknown }>;
}

/** Whether the page has its final layout: fonts in, its fade-in over, and every pinned section set up. */
export function layoutReady(page: PageLike): boolean {
  if (page.fonts && page.fonts.status !== "loaded") return false;
  if (page.querySelector("[data-page-transition]")?.getAnimations?.().some((a) => a.playState === "running")) return false;
  return Array.from(page.querySelectorAll(PINNED)).every((section) => section.querySelector(".pin-spacer, [data-stage-ready]"));
}

/** Set on <html> while a page is being put back: its content is not shown until it stands where it was. */
export const RESTORING = "restoring";
/** Give up waiting after this long, and show the page as far down as it goes. */
export const RESTORE_LIMIT_MS = 2000;
/** The page has to stay ready, at the same height, for this many frames in a row. */
export const SETTLED_FRAMES = 4;

export interface RestoreEnv {
  ready(): boolean;
  /** The page's full height, and the window's (px). */
  heights(): { page: number; window: number };
  jump(y: number): void;
  frame(run: () => void): number;
  cancel(id: number): void;
  now(): number;
  hide(on: boolean): void;
}

const browser = (): RestoreEnv => ({
  ready: () => layoutReady(document),
  heights: () => ({ page: document.documentElement.scrollHeight, window: window.innerHeight }),
  // At once, whatever the page's own scroll behaviour.
  jump: (y) => window.scrollTo({ top: y, left: 0, behavior: "instant" }),
  frame: (run) => requestAnimationFrame(run),
  cancel: (id) => cancelAnimationFrame(id),
  now: () => performance.now(),
  hide: (on) => {
    if (on) document.documentElement.dataset[RESTORING] = "";
    else delete document.documentElement.dataset[RESTORING];
  },
});

/**
 * Puts the page back at `y`. It jumps there at once and again on every frame until the layout is ready, tall
 * enough and steady (or the time is up), so everything driven by scrolling ends in the state it had there,
 * and only then shows the page. Returns a function that stops it, and says whether it was still under way.
 */
export function restorePlace(y: number, env: RestoreEnv = browser()): () => boolean {
  if (y <= 0) {
    env.jump(0);
    return () => false;
  }
  const began = env.now();
  let height = 0;
  let steady = 0;
  let id = 0;
  let over = false;
  const finish = () => {
    if (over) return false;
    over = true;
    env.cancel(id);
    env.hide(false);
    return true;
  };
  const step = () => {
    const now = env.heights();
    steady = env.ready() && now.page === height && now.page - now.window >= y - 1 ? steady + 1 : 0;
    height = now.page;
    env.jump(y);
    if (steady >= SETTLED_FRAMES || env.now() - began >= RESTORE_LIMIT_MS) finish();
    else id = env.frame(step);
  };
  env.hide(true);
  step();
  return finish;
}
