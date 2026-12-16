import { ArrowUp } from "lucide-react";
import { useEffect, useRef, useState, type RefObject } from "react";

/** Past this scroll offset the header becomes a floating pill. */
export const FLOAT_AFTER_PX = 40;

/** How far down the page is, from 0 to 1. */
export function scrollFraction(scrollY: number, scrollHeight: number, viewportHeight: number): number {
  const max = scrollHeight - viewportHeight;
  if (max <= 0) return 0;
  return Math.min(1, Math.max(0, scrollY / max));
}

/**
 * Reads the scroll position once per frame. The progress bar is updated directly (no re-render);
 * `floating` and `pastScreen` change state only when they flip. No pointer tracking, nothing sent.
 */
export function useScrollChrome(): { progressRef: RefObject<HTMLDivElement>; floating: boolean; pastScreen: boolean } {
  const progressRef = useRef<HTMLDivElement>(null);
  const [floating, setFloating] = useState(false);
  const [pastScreen, setPastScreen] = useState(false);

  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      const y = window.scrollY;
      const fraction = scrollFraction(y, document.documentElement.scrollHeight, window.innerHeight);
      if (progressRef.current) progressRef.current.style.transform = `scaleX(${fraction})`;
      setFloating(y > FLOAT_AFTER_PX);
      setPastScreen(y > window.innerHeight);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    // The page grows as content loads or the route changes, without a scroll event.
    const resize = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(schedule);
    resize?.observe(document.body);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      resize?.disconnect();
    };
  }, []);

  return { progressRef, floating, pastScreen };
}

/** Keeps an element out of the tab order and the accessibility tree while it is hidden. */
export function useInert<T extends HTMLElement>(inert: boolean): RefObject<T> {
  const ref = useRef<T>(null);
  useEffect(() => {
    if (ref.current) ref.current.inert = inert;
  }, [inert]);
  return ref;
}

/** Thin bar at the very top showing how far down the page is. Decorative: the scrollbar says the same. */
export function ScrollProgress({ barRef }: { barRef: RefObject<HTMLDivElement> }) {
  return <div ref={barRef} aria-hidden="true" className="site-progress" />;
}

/** Bottom-right button, shown after one screen. Scrolls to the top and moves focus to `focusId`. */
export function BackToTop({ shown, focusId }: { shown: boolean; focusId: string }) {
  const ref = useInert<HTMLButtonElement>(!shown);
  const toTop = () => {
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
    document.getElementById(focusId)?.focus({ preventScroll: true });
  };
  return (
    <button
      ref={ref}
      type="button"
      data-shown={shown}
      onClick={toTop}
      className="site-to-top fixed right-4 bottom-4 z-40 grid size-11 cursor-pointer place-items-center rounded-full border border-ink bg-canvas text-ink shadow-[var(--shadow-float)] sm:right-6 sm:bottom-6"
    >
      <ArrowUp className="size-4" strokeWidth={2} aria-hidden="true" />
      <span className="sr-only">Back to top</span>
    </button>
  );
}
