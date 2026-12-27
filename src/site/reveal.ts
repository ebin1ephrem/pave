import { useLayoutEffect, useRef, type RefObject } from "react";

// Scroll reveals on the public site. Content is visible by default: the hidden starting state exists
// only under html.reveal-ready (set here, by script) and only on screen with no reduced-motion
// preference (src/index.css, "Reveal"). Anything already in view when the page is set up is never
// hidden. Each element reveals once and is then handed back to its normal styles.
// Nothing is stored, sent or logged: positions are read once, and the observer only says
// "this element is now on screen".

export const REVEAL_READY_CLASS = "reveal-ready";
export const REVEAL_CLASS = "reveal";
export const REVEALED_CLASS = "is-revealed";
/**
 * What may reveal is chosen in the markup, never guessed: `data-reveal` on a large visual reveals
 * it as one piece; `data-reveal="row"` on a group of cards reveals only its first row of cards;
 * `data-reveal="list"` on a list reveals its items one after another.
 * Headings, running text, the hero, the closing band and the footer are never marked.
 */
export const REVEAL_ATTR = "data-reveal";
/** Delay between cards in the same row. */
export const STAGGER_MS = 70;
/** Delay between items of a list. */
export const LIST_STEP_MS = 160;
/** At most this many steps of delay, so a long row never waits long. */
export const MAX_STAGGER_STEPS = 5;
/** Items whose tops are this close (px) count as one row. */
const ROW_TOLERANCE_PX = 4;

export interface RevealEl {
  classList: { add(...t: string[]): void; remove(...t: string[]): void };
  style: { setProperty(name: string, value: string): void; removeProperty(name: string): string };
  getBoundingClientRect(): { top: number; bottom: number; left: number };
  addEventListener(type: string, listener: (e: Event) => void): void;
  removeEventListener(type: string, listener: (e: Event) => void): void;
}

export interface RevealTarget {
  el: RevealEl;
  delayMs: number;
}

export interface ObserverLike {
  observe(el: RevealEl): void;
  unobserve(el: RevealEl): void;
  disconnect(): void;
}

export type CreateObserver = (onEnter: (entries: { target: RevealEl; isIntersecting: boolean }[]) => void) => ObserverLike;

/** Delay for each item: by its place in its row (same top), left to right, capped. */
export function staggerDelays(rects: { top: number; left: number }[]): number[] {
  const delays = new Array<number>(rects.length).fill(0);
  const rows: { top: number; left: number; i: number }[][] = [];
  for (const r of rects.map((r, i) => ({ ...r, i })).sort((a, b) => a.top - b.top)) {
    const row = rows.at(-1);
    if (row && Math.abs(r.top - row[0]!.top) <= ROW_TOLERANCE_PX) row.push(r);
    else rows.push([r]);
  }
  for (const row of rows) {
    row.sort((a, b) => a.left - b.left).forEach((r, place) => (delays[r.i] = Math.min(place, MAX_STAGGER_STEPS) * STAGGER_MS));
  }
  return delays;
}

/** The items in the first row: those whose tops are level with the highest one. */
export function firstRow(rects: { top: number }[]): number[] {
  if (rects.length === 0) return [];
  const top = Math.min(...rects.map((r) => r.top));
  return rects.flatMap((r, i) => (Math.abs(r.top - top) <= ROW_TOLERANCE_PX ? [i] : []));
}

/**
 * Hides what is below the fold and reveals it once as it comes into view. Anything already on
 * screen is left alone. Does nothing at all with reduced motion or without IntersectionObserver.
 * `seen` remembers elements already handled, so nothing reveals twice. Returns the cleanup, which
 * shows anything still waiting so nothing can be left hidden.
 */
export function startReveal(opts: {
  root: { classList: { add(t: string): void; remove(t: string): void } };
  targets: RevealTarget[];
  viewportHeight: number;
  reducedMotion: boolean;
  createObserver: CreateObserver | null;
  seen: WeakSet<object>;
}): () => void {
  const { root, targets, viewportHeight, reducedMotion, createObserver, seen } = opts;
  if (reducedMotion || !createObserver) return () => {};
  root.classList.add(REVEAL_READY_CLASS);

  const pending = new Set<RevealEl>();
  const settle = (el: RevealEl) => {
    el.classList.remove(REVEAL_CLASS, REVEALED_CLASS);
    el.style.removeProperty("--reveal-delay");
  };
  // Once the reveal has played, the element goes back to its own styles (hover, its own transitions).
  const settleWhenDone = (el: RevealEl) => {
    const done = (e: Event) => {
      if ((e.target as unknown) !== el) return;
      el.removeEventListener("transitionend", done);
      settle(el);
    };
    el.addEventListener("transitionend", done);
  };

  const observer = createObserver((entries) => {
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting || !pending.has(target)) continue;
      pending.delete(target);
      observer.unobserve(target);
      settleWhenDone(target);
      target.classList.add(REVEALED_CLASS);
    }
  });

  for (const t of targets) {
    if (seen.has(t.el)) continue;
    seen.add(t.el);
    const r = t.el.getBoundingClientRect();
    if (r.top < viewportHeight && r.bottom > 0) continue; // already on screen: never hidden
    t.el.style.setProperty("--reveal-delay", `${t.delayMs}ms`);
    t.el.classList.add(REVEAL_CLASS);
    pending.add(t.el);
    observer.observe(t.el);
  }

  return () => {
    observer.disconnect();
    for (const el of pending) {
      settle(el);
      seen.delete(el);
    }
    pending.clear();
    root.classList.remove(REVEAL_READY_CLASS);
  };
}

// Choosing what reveals (browser only) ------------------------------------------------------------

/** Anything hidden, positioned as an overlay, or already moved by its own styles stays put. */
function skip(el: Element, win: Window): boolean {
  const s = win.getComputedStyle(el);
  return (
    s.display === "none" ||
    s.position === "absolute" ||
    s.position === "fixed" ||
    (s.transform !== "none" && s.transform !== "") ||
    (s.translate !== "none" && s.translate !== "" && s.translate !== undefined)
  );
}

/**
 * The marked visuals in main, and the first row of each marked card group, cards in a row a little
 * after one another. Nothing inside the page's hero (main's first child, when it is a header).
 */
export function collectTargets(main: Element | null, win: Window): RevealTarget[] {
  if (!main) return [];
  const first = main.firstElementChild;
  const hero = first?.tagName === "HEADER" ? first : null;
  const out: RevealTarget[] = [];
  for (const el of Array.from(main.querySelectorAll<HTMLElement>(`[${REVEAL_ATTR}]`))) {
    if (hero?.contains(el) || skip(el, win)) continue;
    if (el.getAttribute(REVEAL_ATTR) === "list") {
      Array.from(el.children).forEach((c, i) => {
        if (c instanceof HTMLElement && !skip(c, win)) out.push({ el: c, delayMs: Math.min(i, MAX_STAGGER_STEPS) * LIST_STEP_MS });
      });
      continue;
    }
    if (el.getAttribute(REVEAL_ATTR) !== "row") {
      out.push({ el, delayMs: 0 });
      continue;
    }
    const cards = Array.from(el.children).filter((c): c is HTMLElement => c instanceof HTMLElement && !skip(c, win));
    const rects = cards.map((c) => c.getBoundingClientRect());
    const row = firstRow(rects);
    const delays = staggerDelays(row.map((i) => rects[i]!));
    row.forEach((i, k) => out.push({ el: cards[i]!, delayMs: delays[k]! }));
  }
  return out;
}

/** Root margin: an item reveals once it is 40px inside the bottom of the screen. */
const ROOT_MARGIN = "0px 0px -40px 0px";

/**
 * Sets up the reveals for the page inside `siteRef` (its main) each time `pageKey`
 * changes. Runs before paint, so nothing in view is ever drawn hidden first.
 */
export function useReveal(siteRef: RefObject<HTMLElement>, pageKey: string): void {
  const seen = useRef(new WeakSet<object>());
  useLayoutEffect(() => {
    const site = siteRef.current;
    if (!site) return;
    const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    const io = typeof IntersectionObserver === "undefined" ? null : IntersectionObserver;
    if (reducedMotion || !io) return;
    return startReveal({
      root: document.documentElement,
      targets: collectTargets(site.querySelector(":scope > main"), window),
      viewportHeight: window.innerHeight,
      reducedMotion,
      createObserver: (onEnter) =>
        new io(
          (entries) => onEnter(entries.map((e) => ({ target: e.target as unknown as RevealEl, isIntersecting: e.isIntersecting }))),
          { rootMargin: ROOT_MARGIN },
        ) as unknown as ObserverLike,
      seen: seen.current,
    });
  }, [siteRef, pageKey]);
}
