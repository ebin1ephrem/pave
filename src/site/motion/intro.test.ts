import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FAILSAFE_MS, READY_BY_MS, SKIP_FADE_MS, type IntroStage } from "./intro-boot";
import { LETTERS } from "./intro-letters";
import { FORMER_SIZE, INTRO_TIMES, LATE_MS, SIZE_NOW, WORDMARK, introFontSize, playIntro } from "./intro-play";
import { BODY_SHARE, WAVE, between, lengthOf, makeThread, outlinePoints, threadAt } from "./intro-thread";
import { REDUCED_MOTION_QUERY } from "./use-motion";

const ROOT = join(__dirname, "..", "..", "..");
const read = (...p: string[]) => readFileSync(join(ROOT, ...p), "utf8").replace(/\r\n/g, "\n");
const boot = read("src", "site", "motion", "intro-boot.ts");
const play = read("src", "site", "motion", "intro-play.ts");
const all = [boot, play, read("src", "site", "motion", "intro-thread.ts"), read("src", "site", "motion", "intro-letters.ts")].join("\n");
const css = read("src", "index.css");

/** Just enough of an element for the intro. There is no browser in these tests. */
class El {
  className = "";
  textContent = "";
  type = "";
  data = "";
  inert = false;
  dataset: Record<string, string> = {};
  style: Record<string, string> = {};
  attrs: Record<string, string> = {};
  kids: El[] = [];
  parent: El | null = null;
  heard = new Map<string, (e: unknown) => void>();
  constructor(readonly tag: string) {}
  append(...els: El[]) {
    els.forEach((e) => (e.parent = this));
    this.kids.push(...els);
  }
  prepend(el: El) {
    el.parent = this;
    this.kids.unshift(el);
  }
  after(el: El) {
    el.parent = this.parent;
    this.parent!.kids.splice(this.parent!.kids.indexOf(this) + 1, 0, el);
  }
  remove() {
    if (this.parent) this.parent.kids = this.parent.kids.filter((k) => k !== this);
    this.parent = null;
  }
  setAttribute(name: string, value: string) {
    this.attrs[name] = value;
  }
  addEventListener(type: string, fn: (e: unknown) => void) {
    this.heard.set(type, fn);
  }
  removeEventListener(type: string, fn: unknown) {
    if (this.heard.get(type) === fn) this.heard.delete(type);
  }
  getBoundingClientRect() {
    return { left: 112, top: 20, width: 36, height: 24, right: 148, bottom: 44 };
  }
  animate = (frames: { transform?: string }[], timing: { duration: number }) => {
    const a = { from: frames[0]!.transform, onfinish: null as null | (() => void), cancel: vi.fn(), pause: vi.fn() };
    animations.push(a);
    setTimeout(() => a.onfinish?.(), timing.duration);
    return a;
  };
  getContext() {
    return new Proxy({} as Record<string, unknown>, {
      get: (t, k) => (k in t ? t[k as string] : (...args: unknown[]) => void drawn.push([String(k), ...args])),
      set: (t, k, v) => ((t[k as string] = v), true),
    });
  }
}
let animations: { from?: string; cancel: ReturnType<typeof vi.fn>; pause: ReturnType<typeof vi.fn> }[] = [];
let drawn: unknown[][] = [];

function browser({ path = "/", reduced = false, faces = 1 } = {}) {
  animations = [];
  drawn = [];
  const [html, body, root, mark] = [new El("html"), new El("body"), new El("div"), new El("span")];
  mark.textContent = "PAVE";
  body.append(root);
  const doc = new El("document");
  const win = new El("window");
  let frames = 0;
  Object.assign(html, { clientWidth: 1280, clientHeight: 800 });
  const document = Object.assign(doc, {
    documentElement: html,
    body,
    createElement: (tag: string) => new El(tag),
    createTextNode: () => new El("#text"),
    createRange: () => ({ setStart() {}, setEnd() {}, getBoundingClientRect: () => mark.getBoundingClientRect() }),
    getElementById: () => root,
    querySelector: (s: string) => (s === WORDMARK ? mark : null),
    fonts: { load: vi.fn(async () => Array(faces).fill({})) },
  });
  // Any touch of the browser's storage fails the test.
  const storage = { get: () => { throw new Error("storage was used"); } };
  Object.defineProperties(win, { sessionStorage: storage, localStorage: storage });
  Object.defineProperty(doc, "cookie", { ...storage, set: storage.get });
  vi.stubGlobal("window", Object.assign(win, { location: { pathname: path }, devicePixelRatio: 1, matchMedia: (q: string) => ({ matches: q === REDUCED_MOTION_QUERY && reduced }) }));
  vi.stubGlobal("document", document);
  vi.stubGlobal("getComputedStyle", () => ({ fontSize: "15px", fontWeight: "500", fontFamily: "Inter", lineHeight: "24px", letterSpacing: "-0.3px", getPropertyValue: (n: string) => new RegExp(`${n}: (#\\w+);`).exec(css)![1] }));
  vi.stubGlobal("Path2D", class {});
  vi.stubGlobal("requestAnimationFrame", (fn: () => void) => (frames++, setTimeout(fn, 16)));
  vi.stubGlobal("cancelAnimationFrame", (id: number) => clearTimeout(id));
  const host = () => body.kids.find((k) => k.className === "intro");
  return {
    html, body, root, doc, win, host, fonts: document.fonts,
    frames: () => frames,
    skip: () => host()!.kids.find((k) => k.tag === "button")!,
    part: (name: string) => host()?.kids.find((k) => k.className === name),
    press: (key: string) => doc.heard.get("keydown")?.({ key }),
  };
}

type Load = () => Promise<{ playIntro: (stage: IntroStage) => () => void }>;
async function start(load: Load = async () => ({ playIntro }), show = true) {
  vi.resetModules();
  vi.doMock("@/site/config", async (orig) => ({ ...(await orig<object>()), SHOW_INTRO: show }));
  (await import("./intro-boot")).bootIntro(load);
}
const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);
const never: Load = () => new Promise(() => {});

beforeEach(() => void vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] }));
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.doUnmock("@/site/config");
});

/** The page as it has to be once the intro is over, however it ended. */
function expectRevealed(b: ReturnType<typeof browser>) {
  expect(b.host()).toBeUndefined();
  expect(b.root.inert).toBe(false);
  expect(b.html.dataset).toEqual({});
  expect([...b.doc.heard.keys(), ...b.win.heard.keys()]).toEqual([]);
}

describe("when the landing intro plays", () => {
  it("plays on every load of the home page, using no storage", async () => {
    for (let load = 0; load < 3; load++) {
      const b = browser();
      await start();
      expect(b.host()).toBeDefined();
      await pass(FAILSAFE_MS);
      expectRevealed(b);
    }
    expect(all).not.toMatch(/storage|indexedDB|cookie|caches\b/i);
  });

  it("does not play on another page, nor when a link inside the site then leads to the home page", async () => {
    const b = browser({ path: "/pricing" });
    await start();
    (window as unknown as { location: { pathname: string } }).location.pathname = "/";
    await pass(10000);
    expectRevealed(b);
    // Started once, when the document loads: the router and the pages know nothing of it.
    const users = readdirSync(join(ROOT, "src"), { recursive: true }).map(String).filter((f) => /\.tsx?$/.test(f) && !/\.test\./.test(f) && /bootIntro\(/.test(read("src", f)));
    expect(users.map((f) => f.replaceAll("\\", "/")).sort()).toEqual(["main.tsx", "site/motion/intro-boot.ts"]);
    expect(read("src", "main.tsx")).toMatch(/^bootIntro\(\);$/m);
    expect(boot).not.toMatch(/popstate|hashchange|pushState/);
  });

  it("does not play under reduced motion, nor when SHOW_INTRO is false", async () => {
    const calm = browser({ reduced: true });
    await start();
    expectRevealed(calm);
    const off = browser();
    await start(undefined, false);
    expectRevealed(off);
  });

  it("starts before React's first render, so the page never shows first, with no inline script", () => {
    const main = read("src", "main.tsx");
    expect(main.indexOf("bootIntro();")).toBeGreaterThan(0);
    expect(main.indexOf("bootIntro();")).toBeLessThan(main.indexOf("createRoot(document"));
    expect(read("index.html").match(/<script\b/g)).toHaveLength(1);
  });
});

describe("while it runs", () => {
  it("makes the page inert and puts Skip first: the only thing in the overlay that takes focus, everything else hidden", async () => {
    const b = browser();
    await start();
    await pass(1000);
    expect(b.root.inert).toBe(true);
    expect(b.body.kids).toEqual([b.host(), b.root]);
    expect(b.skip().textContent).toBe("Skip");
    expect(b.skip().type).toBe("button");
    for (const kid of b.host()!.kids) expect(kid.tag === "button" || kid.attrs["aria-hidden"] === "true", kid.className).toBe(true);
    expect(b.host()!.kids.filter((k) => /^(a|button|input)$/.test(k.tag))).toHaveLength(1);
    expect(b.host()!.attrs).toEqual({});
  });

  it("takes the wordmark and its font from the header, and swaps the drawing for that text when the fill is complete", async () => {
    const b = browser();
    await start();
    await pass(1000);
    expect(b.fonts.load).toHaveBeenCalledWith("500 15px Inter", "PAVE");
    expect(b.part("intro-canvas")).toBeDefined();
    const text = b.part("intro-wordmark")!;
    expect(text.kids[0]!.data).toBe("PAVE");
    expect(text.style).toMatchObject({ font: "500 15px Inter", lineHeight: "24px", letterSpacing: "-0.3px", left: "112px", top: "20px" });
    await pass(INTRO_TIMES.filled - 1000 + 40);
    expect(b.part("intro-canvas")).toBeUndefined();
    expect(animations[0]!.from).toContain(`scale(${introFontSize(1280) / 15})`);
    expect(read("src", "components", "shell", "brand.tsx")).toContain('<span data-wordmark="">PAVE</span>');
  });

  it("draws in a finite loop: no frame is asked for once the fill is complete", async () => {
    const b = browser();
    await start();
    await pass(INTRO_TIMES.filled + 40);
    const [frames, calls] = [b.frames(), drawn.length];
    expect(calls).toBeGreaterThan(0);
    await pass(20000);
    expect([b.frames(), drawn.length]).toEqual([frames, calls]);
  });

  it("travels at 3 s and hands the page over by 4 s", async () => {
    expect(INTRO_TIMES.end).toBeLessThanOrEqual(4000);
    const b = browser();
    await start();
    await pass(INTRO_TIMES.filled - 40);
    expect(animations).toHaveLength(0);
    await pass(80);
    expect(animations).toHaveLength(2);
    expect(b.root.inert).toBe(true);
    await pass(4000 - INTRO_TIMES.filled - 40);
    expectRevealed(b);
  });

  it("runs the same sequence a little later when the font is late, and still ends before the failsafe", async () => {
    const b = browser();
    b.fonts.load.mockImplementation(() => new Promise((done) => setTimeout(() => done([{}]), READY_BY_MS - 50)));
    await start();
    await pass(INTRO_TIMES.filled + LATE_MS - 60);
    expect(animations).toHaveLength(0);
    await pass(INTRO_TIMES.end - INTRO_TIMES.filled + 120);
    expectRevealed(b);
    expect(INTRO_TIMES.end + LATE_MS).toBeLessThan(FAILSAFE_MS - 200);
  });

  it("waits when a frame is held up, instead of jumping ahead", async () => {
    const b = browser();
    await start();
    await pass(600);
    // A busy page: 400 ms without a frame.
    const now = performance.now.bind(performance);
    vi.stubGlobal("performance", { now: () => now() + 400 });
    // Jumping ahead, it would be filled 400 ms sooner by the test's own clock; waiting, 50 ms.
    await pass(INTRO_TIMES.filled - 600 - 100);
    expect(animations).toHaveLength(0);
    await pass(100);
    expect(animations).toHaveLength(2);
    await pass(1000);
    expectRevealed(b);
  });
});

describe("the thread", () => {
  const sizes = [1024, 1280, 1900, 390].map((width) => {
    const size = introFontSize(width);
    const x = (width - size * 2.43) / 2;
    return { width, size, x, thread: makeThread({ x, baseline: 80, size, width }) };
  });
  const last = <T,>(list: readonly T[]) => list[list.length - 1]!;

  it("is 30 percent of the size the wordmark had", () => {
    expect(SIZE_NOW).toBe(0.3);
    expect(FORMER_SIZE).toEqual({ share: 0.22, max: 300 });
    for (const [width, former] of [[1280, 281.6], [1900, 300], [390, 85.8]] as const) expect(introFontSize(width)).toBeCloseTo(former * 0.3, 6);
  });

  it("is one unbroken line: every stretch begins where the last one ended", () => {
    for (const { thread } of sizes) {
      thread.pieces.slice(1).forEach((piece, i) => {
        const [a, b] = [last(thread.pieces[i]!.points), piece.points[0]!];
        expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeLessThan(0.5);
        expect(piece.from).toBe(thread.pieces[i]!.to);
      });
      expect(last(thread.pieces).to).toBe(thread.length);
    }
  });

  it("comes in from beyond the left edge and leaves beyond the right one, with a gentle weave that is gone at the letters", () => {
    for (const { width, size, thread } of sizes) {
      const [enter, leave] = [thread.pieces[0]!.points, last(thread.pieces).points];
      expect(enter[0]!.x).toBeLessThan(0);
      expect(last(leave).x).toBeGreaterThan(width);
      const middle = 80 - (745 / 2048) * size;
      const clear = enter.filter((p) => p.x < enter.at(-1)!.x - size * 0.31);
      const heights = clear.map((p) => Math.abs(p.y - middle));
      expect(Math.max(...heights)).toBeLessThanOrEqual(12);
      expect(Math.max(...heights)).toBeGreaterThan(5);
      expect(last(heights)).toBeLessThan(0.5);
      expect(WAVE.height).toBeLessThanOrEqual(12);
    }
  });

  it("goes round P and its inner loop, A and its inner loop, V, then E, each all the way, joined by short connectors", () => {
    expect(LETTERS.map((l) => l.char).join("")).toBe("PAVE");
    for (const { x, size, thread } of sizes) {
      expect(thread.pieces.map((p) => p.kind)).toEqual(Array.from({ length: 13 }, (_, i) => (i % 2 ? "contour" : "connector")));
      const contours = thread.pieces.filter((p) => p.kind === "contour");
      expect(contours.map((p) => LETTERS[p.letter]!.char + p.contour)).toEqual(["P0", "P1", "A0", "A1", "V0", "E0"]);
      for (const piece of contours) {
        const letter = LETTERS[piece.letter]!;
        const outline = outlinePoints(letter.contours[piece.contour]!).map((p) => ({ x: x + ((letter.x + p.x) * size) / 2048, y: 80 + (p.y * size) / 2048 }));
        for (const p of outline) expect(Math.min(...piece.points.map((q) => Math.hypot(p.x - q.x, p.y - q.y)))).toBeLessThan(0.01);
        expect(piece.to - piece.from).toBeGreaterThanOrEqual(lengthOf([...outline, outline[0]!]) - 0.01);
      }
      for (const link of thread.pieces.slice(1, -1).filter((p) => p.kind === "connector")) expect(link.to - link.from).toBeLessThan(size * 0.5);
    }
  });

  it("shows a body of a fifth of the path behind the head, and at the end nothing but the letters' contours", () => {
    for (const { thread } of sizes) {
      const half = threadAt(thread, 0.5);
      expect(half.head - half.tail).toBeCloseTo(thread.length * BODY_SHARE, 6);
      expect(BODY_SHARE).toBe(0.2);
      const end = threadAt(thread, 1);
      expect(end.body).toEqual([]);
      expect(end.traced).toEqual(thread.pieces.filter((p) => p.kind === "contour"));
      expect(end.traced.every((p) => p.to <= end.head)).toBe(true);
      const piece = thread.pieces[3]!;
      expect(lengthOf(between(piece, piece.from + 5, piece.from + 25))).toBeCloseTo(20, 6);
    }
  });
});

describe("the ways out", () => {
  it.each(["Escape", "the Skip button"])("%s ends it with a fade of 250 ms, and the drawing stops at once", async (how) => {
    const b = browser();
    await start();
    await pass(1500);
    const frames = b.frames();
    b.press("Enter");
    expect(b.html.dataset.intro).toBe("on");
    if (how === "Escape") b.press("Escape");
    else b.skip().heard.get("click")!({});
    expect(b.html.dataset.intro).toBe("leaving");
    const calls = drawn.length;
    await pass(SKIP_FADE_MS - 10);
    expect(b.host()).toBeDefined();
    await pass(20);
    expectRevealed(b);
    expect([b.frames(), drawn.length]).toEqual([frames, calls]);
    expect(SKIP_FADE_MS).toBe(250);
  });

  it("on Skip during the travel puts the wordmark in the header at once and leaves the overlay fading from where it is", async () => {
    const b = browser();
    await start();
    await pass(3400);
    b.press("Escape");
    expect(animations[0]!.cancel).toHaveBeenCalled();
    expect(animations[1]!.pause).toHaveBeenCalled();
    await pass(SKIP_FADE_MS + 10);
    expectRevealed(b);
  });

  it("shows the page at once when the drawing cannot be fetched or throws", async () => {
    const boom = () => {
      throw new Error("broken");
    };
    for (const load of [async () => Promise.reject(new Error("offline")), async () => ({ playIntro: boom }), boom] as Load[]) {
      const b = browser();
      await start(load);
      await pass(1);
      expectRevealed(b);
    }
  });

  it("shows the page after 1.5 s when the font or the drawing is not there, and at once when the font fails", async () => {
    const slow = browser();
    await start(never);
    await pass(READY_BY_MS - 10);
    expect(slow.host()).toBeDefined();
    await pass(20);
    expectRevealed(slow);
    const font = browser();
    font.fonts.load.mockImplementation(() => new Promise(() => {}));
    await start();
    await pass(READY_BY_MS + 10);
    expectRevealed(font);
    const none = browser({ faces: 0 });
    await start();
    await pass(100);
    expectRevealed(none);
  });

  it("reveals the page after 5 s even if the intro breaks after it has started", async () => {
    const b = browser();
    await start(async () => ({
      playIntro: (stage) => {
        stage.ready();
        return () => {
          throw new Error("broken");
        };
      },
    }));
    await pass(FAILSAFE_MS - 10);
    expect(b.host()).toBeDefined();
    await expect(pass(20)).rejects.toThrow("broken");
    expectRevealed(b);
    expect(FAILSAFE_MS).toBe(5000);
  });
});

describe("the intro's rules", () => {
  it("listens to a key, a click and the window's size only; stores nothing and sends nothing", () => {
    const heard = [...all.matchAll(/addEventListener\("(\w+)"/g)].map((m) => m[1]);
    expect(heard.sort()).toEqual(["click", "keydown", "resize"]);
    expect(all).not.toMatch(/pointer|mouse|touch|wheel|"scroll"|fetch\(|XMLHttpRequest|sendBeacon|WebSocket|sessionStorage|localStorage|indexedDB|cookie|console\.|analytics|gtag|dataLayer|postMessage|dispatchEvent/i);
  });

  it("uses no GSAP and animates only transform and opacity", () => {
    expect(all).not.toMatch(/gsap/i);
    const animated = [...(all).matchAll(/\.animate\(\[([^\]]*)\]/g)].flatMap((m) => [...m[1]!.matchAll(/\{ (\w+):/g)].map((k) => k[1]));
    expect([...new Set(animated)].sort()).toEqual(["opacity", "transform"]);
  });

  it("takes its colours from tokens, hides the header's wordmark only while it runs, and keeps the scrollbar's space", () => {
    const block = css.slice(css.indexOf("Landing intro (src/site/motion"), css.indexOf("Header: a full-width bar at the top; past 40px"));
    expect(block).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|transition|animation/i);
    expect(block).toMatch(/html\[data-intro="on"\] #site-home \[data-wordmark\] \{\s*visibility: hidden;/);
    expect(block).toMatch(/html\[data-intro\] \{\s*overflow: hidden;\s*scrollbar-gutter: stable;/);
  });
});
