import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  firstRow,
  MAX_STAGGER_STEPS,
  REVEAL_ATTR,
  REVEAL_CLASS,
  REVEAL_READY_CLASS,
  REVEALED_CLASS,
  STAGGER_MS,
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

const target = (el: RevealEl, delayMs = 0): RevealTarget => ({ el, delayMs });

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
    const inView = fakeEl(100);
    const { root, io } = run([target(below), target(inView)], { reducedMotion: true });
    expect(root.classes.size).toBe(0);
    expect(below.classes.size).toBe(0);
    expect(inView.classes.size).toBe(0);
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
    const { io } = run([target(below, 140)]);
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

  it("takes only the first row of a card group: the cards level with the highest one", () => {
    expect(firstRow([{ top: 400 }, { top: 400 }, { top: 402 }, { top: 700 }, { top: 700 }])).toEqual([0, 1, 2]);
    expect(firstRow([{ top: 0 }, { top: 300 }, { top: 600 }])).toEqual([0]); // stacked on a phone: one card
    expect(firstRow([])).toEqual([]);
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

  it("changes only opacity and transform: a short fade over 8 to 12px, about 400ms, easing out", () => {
    const props = [...block.matchAll(/^\s*([a-z-]+):/gm)].map((m) => m[1]);
    expect(new Set(props)).toEqual(new Set(["transition", "opacity", "transform"]));
    expect(block).toContain("var(--reveal-duration) var(--ease-out)");
    expect(block).toContain("translateY(var(--reveal-distance))");
    expect(Number(css.match(/--reveal-duration: (\d+)ms;/)?.[1])).toBeGreaterThanOrEqual(350);
    expect(Number(css.match(/--reveal-duration: (\d+)ms;/)?.[1])).toBeLessThanOrEqual(450);
    const distance = Number(css.match(/--reveal-distance: (\d+)px;/)?.[1]);
    expect(distance).toBeGreaterThanOrEqual(8);
    expect(distance).toBeLessThanOrEqual(12);
  });

  it("has no on-load entrance any more", () => {
    expect(css).not.toMatch(/reveal-enter|@keyframes site-reveal/);
  });
});

describe("no reveal state in the markup", () => {
  it("no component writes the reveal classes: only reveal.ts adds them, at run time", () => {
    const layout = readFileSync(join(__dirname, "components", "site-layout.tsx"), "utf8");
    expect(layout).not.toMatch(/["' ](reveal|is-revealed|reveal-enter|reveal-ready)["' ]/);
  });

  it("only large visuals and card groups are marked, and on the home page each section after the roadmap: never the hero or footer", () => {
    expect(REVEAL_ATTR).toBe("data-reveal");
    const read = (f: string) => readFileSync(join(__dirname, f), "utf8");
    // The layout marks one thing, the closing band, and only on the home page; the shared hero carries no marks.
    const layout = read("components/site-layout.tsx");
    expect(layout.split(REVEAL_ATTR)).toHaveLength(2);
    expect(layout).toContain('const home = pathname === "/";');
    expect(layout).toContain('data-reveal={home ? "" : undefined}');
    // The home page's seams rise in under 400 ms.
    for (const f of ["components/site-layout.tsx", "pages/home.tsx"]) expect(Number(read(f).match(/\[--reveal-duration:(\d+)ms\]/)![1])).toBeLessThan(400);
    expect(read("components/primitives.tsx")).not.toContain(REVEAL_ATTR);
    const marks = ["pages/home.tsx", "pages/product.tsx", "pages/framework.tsx", "pages/who.tsx", "pages/about.tsx", "pages/faq.tsx", "pages/pricing.tsx", "pages/demo.tsx"]
      .flatMap((f) => [...read(f).matchAll(/<(\w+) data-reveal(?:="(\w+)")?/g)].map((m) => `${f}: ${m[1]}${m[2] ? ` ${m[2]}` : ""}`));
    expect(marks).toEqual([
      "pages/home.tsx: div row", // the framework: its words, then the table
      "pages/home.tsx: div row", // in practice: its words, then the figures
      "pages/home.tsx: div", // the audiences' title
      "pages/home.tsx: div row", // audience cards
      "pages/home.tsx: div row", // the questions
      "pages/product.tsx: div", // each walkthrough block's visual
      "pages/framework.tsx: div", // the nine-stage chart
      "pages/who.tsx: div row", // the program cards
    ]);
  });
});
