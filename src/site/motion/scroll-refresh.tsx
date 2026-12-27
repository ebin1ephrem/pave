import { useEffect } from "react";
import { loadGsap } from "./gsap-loader";
import { useMotion } from "./use-motion";

/** The page wrapper whose fade-in ends a route change (src/lib/page-transition.tsx). */
export const PAGE_TRANSITION_SELECTOR = "[data-page-transition]";

/**
 * Runs `refresh` once the new page's transition has finished: on its animationend (or
 * animationcancel), or at once when no transition is running. No timers. Returns the clean-up.
 */
export function afterPageTransition(page: Element | null, refresh: () => void): () => void {
  const running = page?.getAnimations?.().some((a) => a.playState === "running") ?? false;
  if (!page || !running) {
    refresh();
    return () => undefined;
  }
  const done = (e: Event) => {
    if (e.target !== page) return;
    stop();
    refresh();
  };
  const stop = () => {
    page.removeEventListener("animationend", done);
    page.removeEventListener("animationcancel", done);
  };
  page.addEventListener("animationend", done);
  page.addEventListener("animationcancel", done);
  return stop;
}

/**
 * Draws nothing. Keeps the page's scroll motion (the hero, the climb, the roadmap, the headings)
 * measured: ScrollTrigger measures again once the page's transition has finished, and whenever the
 * body changes size (late images, fonts, opened panels), so pins and scrubs start where they should.
 * Mounted by the one page that has scroll motion, so no other page loads GSAP.
 */
export function ScrollRefresh() {
  const { enabled } = useMotion({ disableOnCoarse: true });

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    let undo: (() => void) | null = null;
    loadGsap()
      .then(({ ScrollTrigger }) => {
        if (cancelled) return;
        const resize = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => ScrollTrigger.refresh());
        resize?.observe(document.body);
        const stop = afterPageTransition(document.querySelector(PAGE_TRANSITION_SELECTOR), () => ScrollTrigger.refresh());
        undo = () => {
          stop();
          resize?.disconnect();
        };
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
      undo?.();
    };
  }, [enabled]);

  return null;
}
