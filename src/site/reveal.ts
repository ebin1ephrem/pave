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
export const ENTER_CLASS = "reveal-enter";
/** Delay between items in the same row, and between the parts of a page's hero. */
export const STAGGER_MS = 70;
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
  /** Part of the page's hero: plays a short entrance on load instead of waiting for scroll. */
  hero: boolean;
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

/** Delays for parts shown one after another (the hero): 0, 70, 140, ... capped. */
export const sequenceDelays = (count: number) =>
  Array.from({ length: count }, (_, i) => Math.min(i, MAX_STAGGER_STEPS) * STAGGER_MS);

/**
 * Hides what is below the fold and reveals it once as it comes into view; plays the hero entrance
 * when the hero is in view. Does nothing at all with reduced motion or without IntersectionObserver.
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
    el.classList.remove(REVEAL_CLASS, REVEALED_CLASS, ENTER_CLASS);
    el.style.removeProperty("--reveal-delay");
  };
  // Once the reveal has played, the element goes back to its own styles (hover, its own transitions).
  const settleWhenDone = (el: RevealEl) => {
    const done = (e: Event) => {
      if ((e.target as unknown) !== el) return;
      el.removeEventListener("transitionend", done);
      el.removeEventListener("animationend", done);
      settle(el);
    };
    el.addEventListener("transitionend", done);
    el.addEventListener("animationend", done);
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
    const inView = r.top < viewportHeight && r.bottom > 0;
    if (inView) {
      if (t.hero) {
        t.el.style.setProperty("--reveal-delay", `${t.delayMs}ms`);
        settleWhenDone(t.el);
        t.el.classList.add(ENTER_CLASS);
      }
      continue; // already on screen: never hidden
    }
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

const GROUP_TAGS = new Set(["UL", "OL", "DL"]);

/** Decorative layers, positioned overlays, anything already moved by its own styles, and forms stay put. */
function skip(el: Element, win: Window): boolean {
  if (el.getAttribute("aria-hidden") === "true" || el.tagName === "FORM" || el.querySelector("form")) return true;
  const s = win.getComputedStyle(el);
  return (
    s.display === "none" ||
    s.position === "absolute" ||
    s.position === "fixed" ||
    (s.transform !== "none" && s.transform !== "") ||
    (s.translate !== "none" && s.translate !== "" && s.translate !== undefined)
  );
}

function isGroup(el: Element, win: Window): boolean {
  if (el.childElementCount < 2) return false;
  return GROUP_TAGS.has(el.tagName) || win.getComputedStyle(el).display === "grid";
}

/** The pieces of a block that reveal on their own: grid and list items, or the child itself. */
function leaves(children: Iterable<Element>, win: Window, depth = 0): HTMLElement[] {
  const out: HTMLElement[] = [];
  for (const el of children) {
    if (!(el instanceof HTMLElement) || skip(el, win)) continue;
    if (depth < 2 && isGroup(el, win)) out.push(...leaves(el.children, win, depth + 1));
    else out.push(el);
  }
  return out;
}

const shellOf = (el: Element) => el.querySelector<HTMLElement>(":scope > .page-shell") ?? el;

/**
 * The page's hero (main's first child, when it is a header) plays a short entrance, part by part.
 * Every other block in main, and the footer, reveal their headings, text blocks and cards as they
 * scroll into view, items in the same row a little after one another.
 */
export function collectTargets(main: Element | null, footer: Element | null, win: Window): RevealTarget[] {
  const out: RevealTarget[] = [];
  const blocks: Element[] = [];
  if (main) {
    const [first, ...rest] = Array.from(main.children);
    if (first?.tagName === "HEADER") {
      const parts: HTMLElement[] = [];
      for (const child of shellOf(first).children) {
        if (!(child instanceof HTMLElement) || skip(child, win)) continue;
        if (child.querySelector("h1") && child.childElementCount >= 2) parts.push(...leaves(child.children, win, 2));
        else parts.push(child);
      }
      const delays = sequenceDelays(parts.length);
      parts.forEach((el, i) => out.push({ el, delayMs: delays[i]!, hero: true }));
    } else if (first) blocks.push(first);
    blocks.push(...rest);
  }
  if (footer) blocks.push(footer);
  for (const block of blocks) {
    if (!(block instanceof HTMLElement) || skip(block, win)) continue;
    const els = leaves(shellOf(block).children, win);
    const delays = staggerDelays(els.map((el) => el.getBoundingClientRect()));
    els.forEach((el, i) => out.push({ el, delayMs: delays[i]!, hero: false }));
  }
  return out;
}

/** Root margin: an item reveals once it is 40px inside the bottom of the screen. */
const ROOT_MARGIN = "0px 0px -40px 0px";

/**
 * Sets up the reveals for the page inside `siteRef` (its main and footer) each time `pageKey`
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
      targets: collectTargets(site.querySelector(":scope > main"), site.querySelector(":scope > footer"), window),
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
