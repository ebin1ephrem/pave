import { ArrowUp } from "lucide-react";
import { useEffect, useRef, useState, type MutableRefObject, type RefObject } from "react";

/** Past this scroll offset the header becomes a floating pill. */
export const FLOAT_AFTER_PX = 40;

/** How far down the page is, from 0 to 1. */
export function scrollFraction(scrollY: number, scrollHeight: number, viewportHeight: number): number {
  const max = scrollHeight - viewportHeight;
  if (max <= 0) return 0;
  return Math.min(1, Math.max(0, scrollY / max));
}

/** The page is at rest once nothing has moved it for this long (ms). */
export const REST_MS = 140;
/** What to do each time the page comes to rest. */
type RestRef = MutableRefObject<(() => void) | null>;

/**
 * Reads the scroll position once per frame. The progress bar is updated directly (no re-render);
 * `floating` and `pastScreen` change state only when they flip. No pointer tracking, nothing sent.
 * `restRef` is called when the page has come to rest.
 */
export function useScrollChrome(): { progressRef: RefObject<HTMLDivElement>; floating: boolean; pastScreen: boolean; restRef: RestRef } {
  const progressRef = useRef<HTMLDivElement>(null);
  const restRef: RestRef = useRef(null);
  const [floating, setFloating] = useState(false);
  const [pastScreen, setPastScreen] = useState(false);

  useEffect(() => {
    let frame = 0;
    let rest = 0;
    const update = () => {
      frame = 0;
      const y = window.scrollY;
      const fraction = scrollFraction(y, document.documentElement.scrollHeight, window.innerHeight);
      if (progressRef.current) progressRef.current.style.transform = `scaleX(${fraction})`;
      setFloating(y > FLOAT_AFTER_PX);
      setPastScreen(y > window.innerHeight);
      window.clearTimeout(rest);
      rest = window.setTimeout(() => restRef.current?.(), REST_MS);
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
      window.clearTimeout(rest);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      resize?.disconnect();
    };
  }, []);

  return { progressRef, floating, pastScreen, restRef };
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

type Box = Pick<DOMRect, "left" | "top" | "right" | "bottom">;
/** Below this width the page's text runs under the button's corner (px). */
export const NARROW_PX = 640;
/** The room kept around the button (px). */
export const CLEAR_PX = 3;

/** Whether any of the boxes comes within CLEAR_PX of the button. */
export const isCovering = (button: Box, boxes: readonly Box[]): boolean =>
  boxes.some((b) => b.right > button.left - CLEAR_PX && b.left < button.right + CLEAR_PX && b.bottom > button.top - CLEAR_PX && b.top < button.bottom + CLEAR_PX);

/** The lines of text and the controls at a box: only what a few points in it hit is measured. */
function contentAt(box: Box): Box[] {
  const found = new Set<Element>();
  for (let y = box.top; y <= box.bottom; y += 11) {
    for (const x of [box.left, (box.left + box.right) / 2, box.right]) for (const el of document.elementsFromPoint(x, y)) found.add(el);
  }
  const boxes: Box[] = [];
  // The cohort grid lets every point through while it fades in, so it is looked for by name.
  const grid = document.querySelector("[data-grid-panel]");
  if (grid && Number(getComputedStyle(grid).opacity) > 0) boxes.push(grid.getBoundingClientRect());
  const range = document.createRange();
  for (const el of found) {
    if (!el.closest("main, footer")) continue;
    if (el.matches('summary, input, textarea, select, [data-slot="button"]')) boxes.push(el.getBoundingClientRect());
    for (const node of el.childNodes) {
      if (node.nodeType !== Node.TEXT_NODE || !node.nodeValue?.trim()) continue;
      range.selectNodeContents(node);
      boxes.push(...range.getClientRects());
    }
  }
  return boxes;
}

/** On a narrow window, marks the button (data-aside) while it would stand on text or a control, each time the page
 *  has come to rest: never while it moves. It only fades (index.css): it stays in the tab order, and shows when it
 *  has keyboard focus. */
function useStepAside(ref: RefObject<HTMLElement>, restRef: RestRef, shown: boolean) {
  useEffect(() => {
    const el = ref.current;
    if (!el || !shown) return;
    restRef.current = () => {
      // Its own place, whatever its entrance has moved it by.
      const { offsetLeft: left, offsetTop: top } = el;
      const box = { left, top, right: left + el.offsetWidth, bottom: top + el.offsetHeight };
      el.toggleAttribute("data-aside", window.innerWidth < NARROW_PX && isCovering(box, contentAt(box)));
    };
    return () => {
      restRef.current = null;
    };
  }, [ref, restRef, shown]);
}

/** Bottom-right button, shown after one screen. Scrolls to the top and moves focus to `focusId`.
 *  It stands in a landmark of its own, inert while the button is hidden. */
export function BackToTop({ shown, focusId, restRef }: { shown: boolean; focusId: string; restRef: RestRef }) {
  const nav = useInert<HTMLElement>(!shown);
  const button = useRef<HTMLButtonElement>(null);
  useStepAside(button, restRef, shown);
  const toTop = () => {
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
    document.getElementById(focusId)?.focus({ preventScroll: true });
  };
  return (
    <nav ref={nav} aria-label="Back to top">
      <button
        ref={button}
        type="button"
        data-shown={shown}
        onClick={toTop}
        className="site-to-top fixed right-4 bottom-4 z-40 grid size-11 cursor-pointer place-items-center rounded-full border border-ink bg-canvas text-ink shadow-[var(--shadow-float)] max-[379px]:right-1 max-[379px]:bottom-1 sm:right-6 sm:bottom-6"
      >
        <ArrowUp className="size-4" strokeWidth={2} aria-hidden="true" />
        <span className="sr-only">Back to top</span>
      </button>
    </nav>
  );
}
