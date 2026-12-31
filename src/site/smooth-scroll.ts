// Smooth scrolling for in-page anchor links on the public site (UI-2, item 1). One module: the
// site layout's ScrollManager asks it how to move to a #target. Removing this file and that call
// brings back the instant jump.
//
// It never listens to the wheel, touch or keyboard and adds no listeners of any kind: it only acts
// when a link has already changed the address (react-router's location), so the browser's own
// scrolling is never taken over. People who ask for reduced motion get an instant jump.

type MatchMedia = (query: string) => { matches: boolean };

export const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

/** True when the person asked for reduced motion, or when it cannot be known (no matchMedia). */
export function prefersReducedMotion(matchMedia: MatchMedia | undefined = typeof window === "undefined" ? undefined : window.matchMedia?.bind(window)): boolean {
  if (!matchMedia) return true;
  return matchMedia(REDUCED_MOTION_QUERY).matches;
}

/** "smooth" only when motion is welcome; otherwise the instant "auto". */
export function anchorBehavior(reducedMotion: boolean): ScrollBehavior {
  return reducedMotion ? "auto" : "smooth";
}

interface Target {
  scrollIntoView(options: ScrollIntoViewOptions): void;
  focus(options?: FocusOptions): void;
  hasAttribute(name: string): boolean;
  setAttribute(name: string, value: string): void;
  matches?(selector: string): boolean;
}

const FOCUSABLE = "a[href], button, input, select, textarea, summary, [tabindex], [contenteditable]";

/**
 * Brings an anchor target into view and moves keyboard focus to it, so the next Tab continues from
 * there. A target that cannot take focus gets tabindex="-1" (focusable by script only, not added to
 * the tab order). Focus never scrolls on its own: the scroll above is the only movement.
 */
export function goToAnchor(target: Target, { smooth }: { smooth: boolean }): void {
  target.scrollIntoView({ behavior: smooth ? anchorBehavior(prefersReducedMotion()) : "auto", block: "start" });
  if (!target.hasAttribute("tabindex") && !target.matches?.(FOCUSABLE)) target.setAttribute("tabindex", "-1");
  target.focus({ preventScroll: true });
}
