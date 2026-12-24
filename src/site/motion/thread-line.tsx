import { useEffect, useRef } from "react";
import { useLocation } from "react-router-dom";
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
 * A thin accent line down the left edge of the public site that draws from top to bottom as the page
 * scrolls, ending in a small dot. Scrubbed by ScrollTrigger to the scroll position, so it moves only
 * when the page does: no timers, nothing looping. Decoration only: hidden from assistive technology,
 * never takes a click, and only on wide screens where the page margin leaves room for it.
 *
 * - The dot moves with a transform (y, in px of the track's height), so scrolling does no layout work.
 * - The page height is measured again (ScrollTrigger.refresh, with invalidateOnRefresh) after each
 *   route change once the page transition has finished, and whenever the body changes size (late
 *   images, fonts, opened panels). The site layout scrolls a new page to the top before this runs,
 *   so the line starts again from the top.
 *
 * Motion off (reduced motion, touch screens, before GSAP loads, or if it fails to load): the line is
 * drawn in full and the dot sits at its foot, both still.
 */
export function ThreadLine() {
  const { enabled } = useMotion({ disableOnCoarse: true });
  const { pathname } = useLocation();
  const track = useRef<HTMLDivElement>(null);
  const line = useRef<HTMLSpanElement>(null);
  const dot = useRef<HTMLSpanElement>(null);
  const refresh = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    let undo: (() => void) | null = null;
    loadGsap()
      .then(({ gsap, ScrollTrigger }) => {
        if (cancelled || !track.current || !line.current || !dot.current) return;
        const trackEl = track.current;
        // Moved once to the top of the track; from here on only its transform changes.
        gsap.set(dot.current, { top: 0 });
        const timeline = gsap.timeline({
          defaults: { ease: "none" },
          scrollTrigger: {
            trigger: document.documentElement,
            start: "top top",
            end: "bottom bottom",
            scrub: true,
            invalidateOnRefresh: true,
          },
        });
        timeline.fromTo(line.current, { scaleY: 0 }, { scaleY: 1 }, 0).fromTo(dot.current, { y: 0 }, { y: () => trackEl.clientHeight }, 0);
        refresh.current = () => ScrollTrigger.refresh();
        const resize = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => ScrollTrigger.refresh());
        resize?.observe(document.body);
        undo = () => {
          resize?.disconnect();
          refresh.current = null;
          timeline.scrollTrigger?.kill();
          timeline.kill();
          gsap.set([line.current, dot.current], { clearProps: "transform,top" });
        };
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
      undo?.();
    };
  }, [enabled]);

  // After a route change: measure the new page once its transition has finished.
  useEffect(() => {
    const run = refresh.current;
    if (!enabled || !run) return;
    return afterPageTransition(document.querySelector(PAGE_TRANSITION_SELECTOR), run);
  }, [pathname, enabled]);

  return (
    <div
      ref={track}
      aria-hidden="true"
      data-motion={enabled ? "on" : "off"}
      className="thread-line pointer-events-none fixed top-0 bottom-2 left-4 z-30 hidden w-[1.5px] lg:block xl:left-6"
    >
      <span ref={line} className="thread-line-draw pointer-events-none absolute inset-0 origin-top bg-accent" />
      <span
        ref={dot}
        className="thread-line-dot pointer-events-none absolute top-full left-1/2 size-[7px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent"
      />
    </div>
  );
}
