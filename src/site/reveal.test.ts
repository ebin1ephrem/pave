import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  ENTER_CLASS,
  MAX_STAGGER_STEPS,
  REVEAL_CLASS,
  REVEAL_READY_CLASS,
  REVEALED_CLASS,
  STAGGER_MS,
  sequenceDelays,
  staggerDelays,
  startReveal,
  type CreateObserver,
  type RevealEl,
  type RevealTarget,
} from "./reveal";

const VIEWPORT = 800;

/** A stand-in element: a class list, a style map, a fixed position and its listeners. */
function fakeEl(top: number, height = 100) {
  const classes = new Set<string>();
  const props = new Map<string, string>();
  const listeners = new Map<string, Set<(e: Event) => void>>();
  const el: RevealEl & { classes: Set<string>; props: Map<string, string>; fire(type: string, from?: object): void } = {
    classes,
    props,
    classList: { add: (...t) => t.forEach((c) => classes.add(c)), remove: (...t) => t.forEach((c) => classes.delete(c)) },
    style: { setProperty: (n, v) => void props.set(n, v), removeProperty: (n) => (props.delete(n), "") },
    getBoundingClientRect: () => ({ top, bottom: top + height, left: 0 }),
    addEventListener: (type, l) => void (listeners.get(type) ?? listeners.set(type, new Set()).get(type)!).add(l),
    removeEventListener: (type, l) => void listeners.get(type)?.delete(l),
    fire: (type, from = el) => [...(listeners.get(type) ?? [])].forEach((l) => l({ target: from } as unknown as Event)),
  };
  return el;
}

function fakeRoot() {
  const classes = new Set<string>();
  return { classes, classList: { add: (t: string) => void classes.add(t), remove: (t: string) => void classes.delete(t) } };
}

/** An observer the test drives by hand: `enter(el)` says the element came on screen. */
function fakeObserver() {
  let callback: Parameters<CreateObserver>[0] = () => {};
  const observed = new Set<RevealEl>();
  let disconnected = false;
  const create: CreateObserver = (cb) => {
    callback = cb;
    return {
      observe: (el) => void observed.add(el),
      unobserve: (el) => void observed.delete(el),
      disconnect: () => {
        disconnected = true;
        observed.clear();
      },
    };
  };
  return {
    create,
    observed,
    enter: (el: RevealEl, isIntersecting = true) => callback([{ target: el, isIntersecting }]),
    get disconnected() {
      return disconnected;
    },
  };
}

const target = (el: RevealEl, hero = false, delayMs = 0): RevealTarget => ({ el, hero, delayMs });

function run(targets: RevealTarget[], opts: { reducedMotion?: boolean; noObserver?: boolean; seen?: WeakSet<object> } = {}) {
  const root = fakeRoot();
  const io = fakeObserver();
  const cleanup = startReveal({
    root,
    targets,
    viewportHeight: VIEWPORT,
    reducedMotion: opts.reducedMotion ?? false,
    createObserver: opts.noObserver ? null : io.create,
    seen: opts.seen ?? new WeakSet(),
  });
  return { root, io, cleanup };
}

describe("startReveal", () => {
  it("with reduced motion does nothing at all: nothing hidden, nothing observed, page not marked", () => {
    const below = fakeEl(2000);
    const hero = fakeEl(100);
    const { root, io } = run([target(below), target(hero, true)], { reducedMotion: true });
    expect(root.classes.size).toBe(0);
    expect(below.classes.size).toBe(0);
    expect(hero.classes.size).toBe(0);
    expect(below.props.size).toBe(0);
    expect(io.observed.size).toBe(0);
  });

  it("without IntersectionObserver does nothing at all, so content stays as it is without script", () => {
    const below = fakeEl(2000);
    const { root } = run([target(below)], { noObserver: true });
    expect(root.classes.size).toBe(0);
    expect(below.classes.size).toBe(0);
  });

  it("marks the page only when it runs, so the hidden state never exists without script", () => {
    const { root } = run([target(fakeEl(2000))]);
    expect([...root.classes]).toEqual([REVEAL_READY_CLASS]);
  });

  it("never hides anything already in view when it starts", () => {
    const inView = fakeEl(300);
    const straddling = fakeEl(VIEWPORT - 20);
    const above = fakeEl(-500); // out of view above: waits, and reveals when scrolled back to
    const { io } = run([target(inView), target(straddling), target(above)]);
    expect(inView.classes.size).toBe(0);
    expect(straddling.classes.size).toBe(0);
    expect(io.observed.has(inView)).toBe(false);
    expect(io.observed.has(straddling)).toBe(false);
    expect(above.classes.has(REVEAL_CLASS)).toBe(true);
  });

  it("hides what is below the fold, then reveals it once when it comes into view", () => {
    const below = fakeEl(1500);
    const { io } = run([target(below, false, 140)]);
    expect(below.classes.has(REVEAL_CLASS)).toBe(true);
    expect(below.classes.has(REVEALED_CLASS)).toBe(false);
    expect(below.props.get("--reveal-delay")).toBe("140ms");
    expect(io.observed.has(below)).toBe(true);

    io.enter(below, false); // reported but not on screen: stays waiting
    expect(below.classes.has(REVEALED_CLASS)).toBe(false);

    io.enter(below);
    expect(below.classes.has(REVEALED_CLASS)).toBe(true);
    expect(io.observed.has(below)).toBe(false); // stops watching: reveal once
  });

  it("does not hide again when scrolling back, and hands the element back to its own styles", () => {
    const below = fakeEl(1500);
    const { io } = run([target(below)]);
    io.enter(below);
    below.fire("transitionend");
    expect(below.classes.size).toBe(0);
    expect(below.props.size).toBe(0);
    io.enter(below, false); // scrolled away
    io.enter(below); // and back
    expect(below.classes.size).toBe(0);
  });

  it("never reveals the same element twice across runs (route changes, footer, call to action)", () => {
    const seen = new WeakSet<object>();
    const shared = fakeEl(1500);
    const first = run([target(shared)], { seen });
    first.io.enter(shared);
    shared.fire("transitionend");
    const second = run([target(shared)], { seen });
    expect(shared.classes.size).toBe(0);
    expect(second.io.observed.has(shared)).toBe(false);
  });

  it("cleanup shows anything still waiting, so nothing can be left hidden", () => {
    const below = fakeEl(1500);
    const { root, io, cleanup } = run([target(below)]);
    cleanup();
    expect(below.classes.size).toBe(0);
    expect(below.props.size).toBe(0);
    expect(root.classes.size).toBe(0);
    expect(io.disconnected).toBe(true);
  });

  it("plays the hero's entrance on load, in order, and never hides a hero part that is in view", () => {
    const parts = [fakeEl(100), fakeEl(200), fakeEl(300)];
    const delays = sequenceDelays(parts.length);
    const { io } = run(parts.map((el, i) => target(el, true, delays[i])));
    parts.forEach((el, i) => {
      expect(el.classes.has(ENTER_CLASS)).toBe(true);
      expect(el.classes.has(REVEAL_CLASS)).toBe(false);
      expect(el.props.get("--reveal-delay")).toBe(`${i * STAGGER_MS}ms`);
    });
    expect(io.observed.size).toBe(0);
    parts[0]!.fire("animationend");
    expect(parts[0]!.classes.size).toBe(0);
  });

  it("ignores transition ends that bubble up from inside the element", () => {
    const below = fakeEl(1500);
    const { io } = run([target(below)]);
    io.enter(below);
    below.fire("transitionend", fakeEl(0)); // a child's transition ending bubbles up
    expect(below.classes.has(REVEALED_CLASS)).toBe(true);
  });
});

describe("stagger", () => {
  it("delays items in the same row 70ms apart, left to right, and starts each row again at 0", () => {
    const rects = [
      { top: 0, left: 600 },
      { top: 0, left: 0 },
      { top: 2, left: 300 }, // same row, within tolerance
      { top: 400, left: 0 },
      { top: 400, left: 300 },
    ];
    expect(staggerDelays(rects)).toEqual([2 * STAGGER_MS, 0, STAGGER_MS, 0, STAGGER_MS]);
  });

  it("caps a long row so the last item never waits long", () => {
    const rects = Array.from({ length: 10 }, (_, i) => ({ top: 0, left: i * 100 }));
    const delays = staggerDelays(rects);
    expect(Math.max(...delays)).toBe(MAX_STAGGER_STEPS * STAGGER_MS);
    expect(STAGGER_MS).toBeGreaterThanOrEqual(60);
    expect(STAGGER_MS).toBeLessThanOrEqual(80);
  });

  it("orders hero parts one after another, capped the same way", () => {
    expect(sequenceDelays(3)).toEqual([0, STAGGER_MS, 2 * STAGGER_MS]);
    expect(Math.max(...sequenceDelays(12))).toBe(MAX_STAGGER_STEPS * STAGGER_MS);
  });
});

describe("reveal styles (src/index.css)", () => {
  const css = readFileSync(join(__dirname, "..", "index.css"), "utf8").replace(/\r\n/g, "\n");
  const media = "@media screen and (prefers-reduced-motion: no-preference) {";
  const block = (() => {
    const start = css.indexOf(media);
    let depth = 0;
    for (let i = start; i < css.length; i++) {
      if (css[i] === "{") depth++;
      else if (css[i] === "}" && --depth === 0) return css.slice(start, i + 1);
    }
    return "";
  })();
  const outside = css.replace(block, "");

  it("puts every reveal rule inside one screen-only, motion-allowed block", () => {
    expect(block).not.toBe("");
    expect(outside).not.toMatch(/\.reveal(?![-\w])|\.is-revealed|\.reveal-enter/);
  });

  it("hides only under the class script sets: every selector in the block starts with :root.reveal-ready", () => {
    const selectors = [...block.slice(media.length).matchAll(/([^{}]+)\{/g)].map((m) => m[1]!.trim());
    expect(selectors.length).toBeGreaterThan(0);
    for (const s of selectors) expect(s.startsWith(`:root.${REVEAL_READY_CLASS} `)).toBe(true);
  });

  it("changes only opacity and transform, using the duration and distance tokens", () => {
    const props = [...block.matchAll(/^\s*([a-z-]+):/gm)].map((m) => m[1]);
    expect(new Set(props)).toEqual(new Set(["transition", "opacity", "transform", "animation"]));
    expect(block).toContain("var(--reveal-duration)");
    expect(block).toContain("translateY(var(--reveal-distance))");
    expect(css).toMatch(/--reveal-duration: (5|6|7)\d\dms;/);
    expect(css).toContain("--reveal-distance: 24px;");
  });

  it("the hero entrance only moves from hidden to its normal state", () => {
    expect(css).toMatch(/@keyframes site-reveal-enter \{\s*from \{\s*opacity: 0;\s*transform: translateY\(var\(--reveal-enter-distance\)\);\s*\}\s*\}/);
  });
});

describe("no reveal state in the markup", () => {
  it("no component writes the reveal classes: only reveal.ts adds them, at run time", () => {
    const layout = readFileSync(join(__dirname, "components", "site-layout.tsx"), "utf8");
    expect(layout).not.toMatch(/["' ](reveal|is-revealed|reveal-enter|reveal-ready)["' ]/);
  });
});
