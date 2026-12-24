import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { LINE_REVEAL, LINE_REVEAL_ATTR, LineReveal, LineRevealMarkup, PENDING, isInViewport, lineIndexes, splitHighlight, splitWords } from "./line-reveal";
import { ACCENT_STEP, CLIMB_BANDS, CLIMB_FACES, CLIMB_HEADING, CLIMB_SENTENCE, CLIMB_SHADED, Climb, ClimbStaircase, FACES, bandRange } from "@/site/components/climb";
import { BALL_RADIUS, CLIMB_VIEWS, HEIGHT, ISO_ELEVATION, LABEL_DEPTH, LABEL_RISE, LABEL_STEPS, SCENE, UNITS, labelFoot, topCentre, turnAngle, viewBefore, viewForBand } from "@/site/components/climb-geometry";
import { BANDS } from "@/site/content";
import { CLIMB_RISE, CLIMB_SCATTER, CLIMB_START_OPACITY, CLIMB_TIMING, CLIMB_WIDE_QUERY, DIMMED, HOP_HEIGHT, PIN_SCREENS, SHADOW_AT_APEX, SQUASH, TURN_EASE, climbMode, climbSchedule, glideUnits } from "./climb-motion";
import { PAGE_TRANSITION_SELECTOR, ThreadLine, afterPageTransition } from "./thread-line";
import { COARSE_POINTER_QUERY, REDUCED_MOTION_QUERY, motionAllowed, watchMotion } from "./use-motion";

const SRC = join(__dirname, "..", "..");
const ROOT = join(SRC, "..");
const rel = (p: string) => relative(ROOT, p).replaceAll("\\", "/");
const read = (p: string) => readFileSync(p, "utf8");
const MOTION_DIR = __dirname;
const motionSources = readdirSync(MOTION_DIR)
  .filter((n) => /\.(ts|tsx)$/.test(n) && !/\.test\./.test(n))
  .map((n) => ({ name: n, text: read(join(MOTION_DIR, n)) }));

const HERO = "Know where every startup in your program stands. Prove how far it moved.";
const HIGHLIGHT = "Prove how far it moved.";
/** The text a screen reader or a copy would get: tags dropped, entities decoded, spaces as in HTML. */
const textOf = (html: string) => html.replace(/<[^>]+>/g, "").replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();

/** A stand-in for window.matchMedia whose answers the test can change. */
function fakeMedia(initial: Record<string, boolean>) {
  const state = { ...initial };
  const listeners = new Map<string, Set<() => void>>();
  const media = (query: string) => ({
    get matches() {
      return state[query] ?? false;
    },
    addEventListener: (_: string, l: () => void) => void (listeners.get(query) ?? listeners.set(query, new Set()).get(query)!).add(l),
    removeEventListener: (_: string, l: () => void) => void listeners.get(query)?.delete(l),
  });
  const set = (query: string, value: boolean) => {
    state[query] = value;
    for (const l of listeners.get(query) ?? []) l();
  };
  return { media: media as unknown as Parameters<typeof watchMotion>[0], set, listeners };
}

describe("useMotion: when motion may run", () => {
  it("is off under reduced motion, and on coarse pointers only when asked", () => {
    expect(motionAllowed({ reduced: false, coarse: false })).toBe(true);
    expect(motionAllowed({ reduced: true, coarse: false })).toBe(false);
    expect(motionAllowed({ reduced: false, coarse: true })).toBe(true);
    expect(motionAllowed({ reduced: false, coarse: true }, { disableOnCoarse: true })).toBe(false);
    expect(motionAllowed({ reduced: true, coarse: true }, { disableOnCoarse: true })).toBe(false);
    expect(REDUCED_MOTION_QUERY).toBe("(prefers-reduced-motion: reduce)");
    expect(COARSE_POINTER_QUERY).toBe("(pointer: coarse), (hover: none)");
  });

  it("follows the settings when they change, and stops listening on clean-up", () => {
    const { media, set, listeners } = fakeMedia({});
    const seen: boolean[] = [];
    const stop = watchMotion(media, { disableOnCoarse: true }, (on) => seen.push(on));
    set(REDUCED_MOTION_QUERY, true);
    set(REDUCED_MOTION_QUERY, false);
    set(COARSE_POINTER_QUERY, true);
    expect(seen).toEqual([true, false, true, false]);
    stop();
    expect([...listeners.values()].every((s) => s.size === 0)).toBe(true);
  });

  it("starts off, so the server render and first paint are the static versions", () => {
    expect(read(join(MOTION_DIR, "use-motion.ts"))).toContain("const [enabled, setEnabled] = useState(false);");
  });
});

describe("ThreadLine", () => {
  const html = renderToStaticMarkup(createElement(MemoryRouter, null, createElement(ThreadLine)));
  const src = read(join(MOTION_DIR, "thread-line.tsx"));

  it("renders static and fully drawn when motion is off: no transform, the dot at its foot", () => {
    // Exactly the static markup of the first version: the dot moves only when motion is on.
    expect(html).toBe(
      '<div aria-hidden="true" data-motion="off" class="thread-line pointer-events-none fixed top-0 bottom-2 left-4 z-30 hidden w-[1.5px] lg:block xl:left-6"><span class="thread-line-draw pointer-events-none absolute inset-0 origin-top bg-accent"></span><span class="thread-line-dot pointer-events-none absolute top-full left-1/2 size-[7px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent"></span></div>',
    );
    expect(html).toContain('data-motion="off"');
    expect(html).not.toMatch(/style=/);
    expect(html).toMatch(/class="thread-line-draw [^"]*absolute inset-0 [^"]*bg-accent"/);
    expect(html).toMatch(/class="thread-line-dot [^"]*top-full[^"]*rounded-full bg-accent"/);
  });

  it("is a 1.5px accent line, hidden from assistive technology, that never takes a click", () => {
    expect(html).toMatch(/^<div aria-hidden="true"/);
    expect(html).toContain("w-[1.5px]");
    expect(html.match(/pointer-events-none/g)).toHaveLength(3);
    expect(html).not.toMatch(/tabindex|role=|<button|<a /);
  });

  it("draws with the scroll position (scrub), with no timers, and measures again on refresh", () => {
    expect(src).toMatch(/scrollTrigger: \{\s*trigger: document\.documentElement,\s*start: "top top",\s*end: "bottom bottom",\s*scrub: true,\s*invalidateOnRefresh: true,\s*\}/);
    expect(src).toContain('useMotion({ disableOnCoarse: true })');
    expect(src).not.toMatch(/setTimeout|setInterval|requestAnimationFrame|repeat|yoyo/);
  });

  it("moves the dot with a transform (y, in px of the track's height), never by animating top", () => {
    expect(src).toContain(".fromTo(dot.current, { y: 0 }, { y: () => trackEl.clientHeight }, 0)");
    // top is set once, when the animation is set up, and never animated.
    expect(src.match(/top: /g)).toHaveLength(1);
    expect(src).toContain("gsap.set(dot.current, { top: 0 });");
    expect(src).not.toMatch(/fromTo\(dot\.current, \{ top/);
    expect(src).not.toMatch(/\.to\(dot\.current, \{ top/);
  });

  it("follows the real page height: a ResizeObserver on the body refreshes the measurements", () => {
    expect(src).toContain("new ResizeObserver(() => ScrollTrigger.refresh())");
    expect(src).toContain("resize?.observe(document.body);");
    expect(src).toContain("resize?.disconnect();");
  });

  it("measures again after each route change, once the page transition has finished", () => {
    expect(src).toContain("const { pathname } = useLocation();");
    expect(src).toMatch(/return afterPageTransition\(document\.querySelector\(PAGE_TRANSITION_SELECTOR\), run\);\s*\}, \[pathname, enabled\]\);/);
    expect(PAGE_TRANSITION_SELECTOR).toBe("[data-page-transition]");
    expect(read(join(SRC, "lib", "page-transition.tsx"))).toContain('data-page-transition=""');
  });

  it("refreshes at once with no transition running, and on the transition's own end event otherwise", () => {
    let refreshed = 0;
    afterPageTransition(null, () => refreshed++);
    expect(refreshed).toBe(1);
    const idle = { getAnimations: () => [{ playState: "finished" }] } as unknown as Element;
    afterPageTransition(idle, () => refreshed++);
    expect(refreshed).toBe(2);

    const listeners = new Map<string, (e: Event) => void>();
    const page = {
      getAnimations: () => [{ playState: "running" }],
      addEventListener: (type: string, l: (e: Event) => void) => listeners.set(type, l),
      removeEventListener: (type: string) => listeners.delete(type),
    } as unknown as Element;
    afterPageTransition(page, () => refreshed++);
    expect(refreshed).toBe(2);
    expect([...listeners.keys()].sort()).toEqual(["animationcancel", "animationend"]);
    listeners.get("animationend")!({ target: {} } as unknown as Event); // a child's animation: ignored
    expect(refreshed).toBe(2);
    listeners.get("animationend")!({ target: page } as unknown as Event);
    expect(refreshed).toBe(3);
    expect(listeners.size).toBe(0);
  });

  it("starts again from the top on a new page: the layout scrolls to 0 before the line measures", () => {
    const layout = read(join(SRC, "site", "components", "site-layout.tsx"));
    // ScrollManager scrolls in a layout effect; the line refreshes in a plain effect, which runs after it.
    expect(layout).toMatch(/useLayoutEffect\(\(\) => \{[\s\S]*?window\.scrollTo\(0, 0\);\s*\}, \[pathname, hash\]\);/);
    expect(src).toMatch(/useEffect\(\(\) => \{\s*const run = refresh\.current;/);
    expect(src).toContain("start: \"top top\"");
  });
});

describe("LineReveal", () => {
  it("renders plain text when motion is off: nothing split, no label of its own", () => {
    const html = renderToStaticMarkup(createElement(LineReveal, { as: "h2", className: "display-md", text: "One assessment, repeated three times." }));
    expect(html).toBe('<h2 class="display-md">One assessment, repeated three times.</h2>');
  });

  it("renders the home hero exactly as before when motion is off", () => {
    const html = renderToStaticMarkup(createElement(LineReveal, { as: "h1", className: "display-xl mt-4", text: HERO, highlight: HIGHLIGHT }));
    expect(html).toBe(
      '<h1 class="display-xl mt-4">Know where every startup in your program stands. <span class="relative sm:whitespace-nowrap"><span class="relative z-10">Prove how far it moved.</span><span aria-hidden="true" class="absolute inset-x-0 bottom-[0.08em] z-0 h-[0.22em] rounded-sm bg-accent"></span></span></h1>',
    );
  });

  it("keeps the heading one intact string for assistive technology and copy when split", () => {
    for (const [text, highlight] of [[HERO, HIGHLIGHT], ["Programs collect plenty of data. Very little of it shows progress.", undefined]] as const) {
      const html = renderToStaticMarkup(createElement(LineRevealMarkup, { as: "h2", text, highlight, split: true }));
      expect(html).toContain(`aria-label="${text}"`);
      // The words keep real spaces between them, so reading or copying gives the sentence as written.
      expect(textOf(html)).toBe(text);
      expect(html.match(/data-line-word=""/g)).toHaveLength(splitWords(text).length);
      // Nothing is hidden from assistive technology except the decorative bar.
      expect(html.replace(/<span aria-hidden="true" class="absolute inset-x-0[^"]*"><\/span>/, "")).not.toContain("aria-hidden");
      expect(html).not.toMatch(/sr-only/);
    }
    expect(textOf(renderToStaticMarkup(createElement(LineRevealMarkup, { as: "h1", text: HERO, highlight: HIGHLIGHT, split: false })))).toBe(HERO);
  });

  it("splits only into words, and groups them into lines by where they sit", () => {
    expect(splitWords("  Prove   how far ")).toEqual(["Prove", "how", "far"]);
    expect(splitHighlight(HERO, HIGHLIGHT)).toEqual({ lead: "Know where every startup in your program stands.", tail: HIGHLIGHT });
    expect(splitHighlight(HERO, "not at the end")).toEqual({ lead: HERO, tail: null });
    expect(lineIndexes([10, 10, 12, 70, 70, 130])).toEqual([0, 0, 0, 1, 1, 2]);
    expect(lineIndexes([])).toEqual([]);
  });

  it("marks only a heading already on screen as pending, before paint, and unmarks it once its tween exists", () => {
    expect(LINE_REVEAL_ATTR).toBe("data-line-reveal");
    expect(PENDING).toBe("pending");
    expect(isInViewport({ top: 100, bottom: 200 }, 800)).toBe(true);
    expect(isInViewport({ top: -50, bottom: 20 }, 800)).toBe(true);
    expect(isInViewport({ top: 900, bottom: 1000 }, 800)).toBe(false);
    expect(isInViewport({ top: -300, bottom: -10 }, 800)).toBe(false);
    const src = read(join(MOTION_DIR, "line-reveal.tsx"));
    expect(src).toMatch(/useBeforePaint\(\(\) => \{[\s\S]*?if \(isInViewport\(el\.getBoundingClientRect\(\), window\.innerHeight\)\) el\.setAttribute\(LINE_REVEAL_ATTR, PENDING\);/);
    // Unmarked straight after the tween is created, and at once if GSAP fails to load.
    expect(src).toMatch(/const tween = gsap\.from\([\s\S]*?\}\);\s*\/\/[^\n]*\n\s*\/\/[^\n]*\n\s*settle\(\);/);
    expect(src).toContain(".catch(settle);");
    // Not the site's other reveal attribute, which would hand the heading to a second animation.
    expect(src).not.toMatch(/["']data-reveal["']/);
    // Never marked in the server render or with motion off.
    expect(renderToStaticMarkup(createElement(LineReveal, { text: HERO }))).not.toContain(PENDING);
    expect(renderToStaticMarkup(createElement(LineRevealMarkup, { text: HERO, split: true }))).toContain('data-line-reveal=""');
  });

  it("hides pending words in CSS, with a one-off safety animation after 1.2 s and no script timer", () => {
    const css = read(join(SRC, "index.css"));
    const block = css.slice(css.indexOf("Line reveal (src/site/motion/line-reveal.tsx)"), css.indexOf("Footer question steps"));
    expect(block).toMatch(/@media screen and \(prefers-reduced-motion: no-preference\) \{\s*\[data-line-reveal="pending"\] \[data-line-word\] \{\s*opacity: 0;\s*animation: line-reveal-safety 1ms linear 1\.2s forwards;\s*\}\s*\}/);
    expect(css).toMatch(/@keyframes line-reveal-safety \{\s*to \{\s*opacity: 1;\s*\}\s*\}/);
    // Nothing outside the no-preference block targets the pending state or the words.
    expect(css.replace(block, "")).not.toMatch(/data-line-reveal|data-line-word/);
    for (const { name, text } of motionSources) expect(text, name).not.toMatch(/setTimeout|setInterval/);
  });

  it("reveals each line in under 400 ms with a small stagger, once, never looping", () => {
    expect(LINE_REVEAL.durationS * 1000).toBeLessThan(400);
    expect(LINE_REVEAL.staggerS * 1000).toBeLessThanOrEqual(100);
    expect(LINE_REVEAL.risePx).toBeLessThanOrEqual(16);
    const src = read(join(MOTION_DIR, "line-reveal.tsx"));
    expect(src).toContain('scrollTrigger: { trigger: el, start: "top 88%", once: true }');
    expect(src).toContain("delay: (i: number) => (lines[i] ?? 0) * LINE_REVEAL.staggerS");
    expect(src).not.toMatch(/repeat|yoyo|setInterval|setTimeout/);
  });
});

describe("motion rules", () => {
  it("uses the one accent colour and no gradient, glow, blur or shadow", () => {
    for (const { name, text } of motionSources) {
      expect(text, name).not.toMatch(/gradient|glow|blur|box-shadow|drop-shadow|\bfilter[:-]|#[0-9a-f]{3,8}\b|rgba?\(/i);
      for (const bg of text.match(/\bbg-[a-z-]+/g) ?? []) expect(bg, name).toBe("bg-accent");
    }
  });

  it("is used on the home hero and two section headings only, and the line is mounted once in the site layout", () => {
    const home = read(join(SRC, "site", "pages", "home.tsx"));
    expect(home.match(/<LineReveal\b/g)).toHaveLength(3);
    expect(home).toMatch(/<LineReveal\s+as="h1"/);
    const users = (dir: string): string[] =>
      readdirSync(dir).flatMap((n) => {
        const p = join(dir, n);
        if (statSync(p).isDirectory()) return users(p);
        return /\.tsx?$/.test(n) && !/\.test\./.test(n) && /<(LineReveal|ThreadLine)\b/.test(read(p)) ? [rel(p)] : [];
      });
    expect(users(SRC).sort()).toEqual(["src/site/components/site-layout.tsx", "src/site/pages/home.tsx"]);
    expect(read(join(SRC, "site", "components", "site-layout.tsx")).match(/<ThreadLine \/>/g)).toHaveLength(1);
  });
});

/** Static imports of a source file, resolved to files ("gsap" and other packages stay as names).
 *  Cached per file: the scan below walks every app file's imports. */
const importCache = new Map<string, string[]>();
function staticImports(file: string): string[] {
  const cached = importCache.get(file);
  if (cached) return cached;
  const found = parseImports(file);
  importCache.set(file, found);
  return found;
}
function parseImports(file: string): string[] {
  const text = read(file).replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
  const specs = [...text.matchAll(/^\s*(?:import|export)\s+(?!type\b)(?:[^"';]*?\sfrom\s+)?["']([^"']+)["']/gm)].map((m) => m[1]!);
  return specs.map((s) => {
    if (!s.startsWith(".") && !s.startsWith("@/")) return s;
    const base = s.startsWith("@/") ? join(SRC, s.slice(2)) : resolve(dirname(file), s);
    for (const c of [base, `${base}.ts`, `${base}.tsx`, join(base, "index.ts"), join(base, "index.tsx")]) {
      if (existsSync(c) && statSync(c).isFile()) return c;
    }
    return base;
  });
}

function reachable(start: string): Set<string> {
  const seen = new Set<string>();
  const stack = [start];
  while (stack.length) {
    const f = stack.pop()!;
    if (seen.has(f)) continue;
    seen.add(f);
    if (existsSync(f) && /\.(ts|tsx)$/.test(f)) stack.push(...staticImports(f));
  }
  return seen;
}

function appFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) return rel(p) === "src/site" ? [] : appFiles(p);
    return /\.(ts|tsx)$/.test(n) && !/\.test\./.test(n) ? [p] : [];
  });
}

describe("GSAP stays on the public site and out of the app", () => {
  // App.tsx and main.tsx hold the router, which has to name the public layout; every other file
  // outside src/site is the app (pages, app layout, components, data).
  const roots = appFiles(SRC).filter((p) => !["src/App.tsx", "src/main.tsx"].includes(rel(p)));

  it("finds the app's files", () => {
    expect(roots.map(rel)).toContain("src/pages/founder/form.tsx");
    expect(roots.map(rel)).toContain("src/components/shell/app-shell.tsx");
  });

  it("no app file reaches GSAP, src/site/motion or P (src/site/p) through its imports", () => {
    const offenders: string[] = [];
    for (const r of roots) {
      for (const f of reachable(r)) {
        if (f === "gsap" || f.startsWith("gsap/") || rel(f).startsWith("src/site/motion/") || rel(f).startsWith("src/site/p/")) offenders.push(`${rel(r)} -> ${f.startsWith("gsap") ? f : rel(f)}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("imports GSAP in one module only, which is loaded only through a dynamic import", () => {
    const importers = [...appFiles(SRC), ...readdirSync(join(SRC, "site"), { recursive: true }).map((n) => join(SRC, "site", String(n)))]
      .filter((p) => /\.(ts|tsx)$/.test(p) && !/\.test\./.test(p) && existsSync(p) && statSync(p).isFile())
      .filter((p) => staticImports(p).some((s) => s === "gsap" || s.startsWith("gsap/")))
      .map(rel);
    expect([...new Set(importers)]).toEqual(["src/site/motion/gsap-bundle.ts"]);
    const mentions = [...appFiles(SRC), ...readdirSync(join(SRC, "site"), { recursive: true }).map((n) => join(SRC, "site", String(n)))]
      .filter((p) => /\.(ts|tsx)$/.test(p) && !/\.test\./.test(p) && existsSync(p) && statSync(p).isFile() && /gsap-bundle/.test(read(p).replace(/\/\*[\s\S]*?\*\//g, "")))
      .map(rel);
    expect([...new Set(mentions)].sort()).toEqual(["src/site/motion/gsap-loader.ts"]);
    const loader = read(join(MOTION_DIR, "gsap-loader.ts"));
    expect(loader).toContain('import("./gsap-bundle")');
    expect(loader).not.toMatch(/^import [^(]*from "\.\/gsap-bundle"/m);
    expect(read(join(MOTION_DIR, "gsap-bundle.ts"))).toContain("gsap.registerPlugin(ScrollTrigger);");
  });

  it("starts loading GSAP only from inside an effect that runs with motion on", () => {
    for (const name of ["thread-line.tsx", "line-reveal.tsx", "climb-motion.tsx"]) {
      const src = read(join(MOTION_DIR, name));
      expect(src, name).toMatch(/useEffect\(\(\) => \{\s*if \(!enabled\) return;[\s\S]*?loadGsap\(\)/);
      expect(src.match(/loadGsap\(\)/g), name).toHaveLength(1);
    }
  });
});

describe("The climb (home page)", () => {
  const html = renderToStaticMarkup(createElement(Climb));
  const flat = renderToStaticMarkup(createElement(Climb, { shaded: false }));
  const component = read(join(SRC, "site", "components", "climb.tsx"));
  const geometry = read(join(SRC, "site", "components", "climb-geometry.ts"));
  const motion = read(join(MOTION_DIR, "climb-motion.tsx"));
  const css = read(join(SRC, "index.css"));
  const climbCss = css.slice(css.indexOf("/* The climb (src/site/components/climb.tsx)"), css.indexOf("/* Line reveal (src/site/motion/line-reveal.tsx)"));
  /** The component's source without the group copy, which is checked on its own. */
  const outsideBands = component.replace(/export const CLIMB_BANDS = \[[\s\S]*?\] as const;/, "");
  /** The markup of one column. */
  const column = (n: number) => html.split('<div class="climb-col"').find((c) => c.startsWith(` data-climb-col="${n}"`)) ?? "";
  const ROWS = CLIMB_BANDS.map((b, i) => `${bandRange(i as 0 | 1 | 2)}${b.name}${b.line}`).join("");
  /** CSS rules of the climb: selector and body. */
  const rules = [...climbCss.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ selector: m[1]!.replace(/\/\*[\s\S]*?\*\//g, "").trim(), body: m[2]! }));

  it("renders the final state at the default view when motion is off: no ball, no hidden state, no inline styles", () => {
    expect(html).toContain('data-climb-mode="static"');
    expect(html).toContain("data-climb-shaded=\"\"");
    expect(html).not.toMatch(/data-climb-ball|data-climb-contact|data-climb-reserve|data-climb-focus|style=|hidden(?!=)|visibility/);
    expect(html).not.toContain("<button");
    expect(html).toMatch(/<div aria-hidden="true" class="climb-scene w-full max-w-\[720px\]"><div class="climb-tilt" data-climb-tilt=""><div class="climb-object" data-climb-object="">/);
    // The default view is the CSS itself: the isometric angle the flat drawing used.
    expect(climbCss).toMatch(/\.climb-tilt \{[^}]*transform: rotateX\(-35\.26deg\);/);
    expect(climbCss).toMatch(/\.climb-object \{\s*inset: 0;\s*transform: rotateY\(45deg\);/);
    expect(CLIMB_VIEWS[1]).toEqual({ azimuth: 45, elevation: ISO_ELEVATION });
    expect(ISO_ELEVATION).toBe(35.26);
  });

  it("has nine columns numbered 1 to 9, each a top and four sides, the number on every side and not on top", () => {
    expect([...html.matchAll(/data-climb-step="(\d)"/g)].map((m) => Number(m[1]))).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(FACES).toEqual(["top", "front", "back", "left", "right"]);
    for (let n = 1; n <= 9; n++) {
      const c = column(n);
      expect(c).toContain(`<div class="climb-move" data-climb-step="${n}" data-climb-band="${Math.ceil(n / 3)}">`);
      for (const face of FACES) expect(c.match(new RegExp(`class="climb-face climb-face--${face}" data-climb-side="${face}"`, "g")), `${n} ${face}`).toHaveLength(1);
      expect(c.match(new RegExp(`<span class="climb-number">${n}</span>`, "g")), `column ${n}`).toHaveLength(4);
      expect(c).toMatch(/data-climb-side="top"><div class="climb-skin" data-climb-face="">(<div class="climb-accent" data-climb-accent=""><\/div>)?<\/div><\/div>/);
    }
    expect(climbCss).toMatch(/\.climb-face \{[^}]*backface-visibility: hidden;/);
  });

  it("uses the accent on column 4 only, and the ball is ink", () => {
    expect(ACCENT_STEP).toBe(4);
    expect(column(4).match(/data-climb-accent/g)).toHaveLength(5);
    expect(html.match(/accent/g)).toHaveLength(10); // class and attribute, on column 4's five faces
    for (const n of [1, 2, 3, 5, 6, 7, 8, 9]) expect(column(n), `column ${n}`).not.toMatch(/accent/);
    for (const r of rules.filter((r) => /--color-accent/.test(r.body))) expect(r.selector, r.selector).toMatch(/climb-accent|^\[data-climb-shaded\] \.climb-face--\w+ \.climb-accent/);
    const withBall = renderToStaticMarkup(createElement(ClimbStaircase, { ball: true }));
    expect(withBall).toContain('<div class="climb-contact" data-climb-contact=""></div><div class="climb-ball" data-climb-ball=""></div>');
    expect(CLIMB_FACES.ball).toBe("ink");
    const ballRules = rules.filter((r) => /climb-ball/.test(r.selector)).map((r) => r.body).join("");
    expect(ballRules).toContain("background: var(--color-ink);");
    expect([...new Set(ballRules.match(/--color-[a-z0-9-]+/g))].sort()).toEqual(["--color-canvas", "--color-ink", "--color-ink-3"]);
  });

  it("says the heading, the sentence, the three rows and the numbers, and nothing else", () => {
    const numbers = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => String(n).repeat(4)).join("");
    // The scene's labels repeat each group's range and name (aria-hidden, like the whole scene).
    const labels = CLIMB_BANDS.map((b, i) => `${bandRange(i as 0 | 1 | 2)}${b.name}`).join("");
    expect(textOf(html)).toBe(`${CLIMB_HEADING}${CLIMB_SENTENCE}${ROWS}${numbers}${labels}`);
    expect(CLIMB_HEADING).toBe("Nine stages. Six dimensions.");
    expect(bandRange(0)).toBe("1 to 3");
  });

  it("is a real ordered list of three rows, with the drawing hidden from assistive technology", () => {
    expect(html.match(/<ol data-climb-rows=""[^>]*>/g)).toHaveLength(1);
    expect(html.match(/<li data-climb-row="\d"/g)).toEqual(['<li data-climb-row="1"', '<li data-climb-row="2"', '<li data-climb-row="3"']);
    expect(html).toMatch(/<section aria-labelledby="climb-heading"[^>]*><div[^>]*><div[^>]*><h2 id="climb-heading"/);
    const home = read(join(SRC, "site", "pages", "home.tsx"));
    expect(home.indexOf("<Climb />")).toBeGreaterThan(home.indexOf("</header>"));
    expect(home.indexOf("<Climb />")).toBeLessThan(home.indexOf("{/* Stat strip */}"));
  });

  it("keeps the group names in one constant, spelt as elsewhere on the site, and no stage wording anywhere else", () => {
    expect(CLIMB_BANDS.map((b) => b.name)).toEqual(BANDS.map((b) => b.name));
    expect(outsideBands).not.toBe(component);
    for (const src of [outsideBands, geometry, motion, climbCss]) {
      expect(src).not.toMatch(/\b(Explore|Validate|Scale)\b/);
      expect(src).not.toMatch(/\b(levels?|questions?|proof|evidence|tests?|criteria)\b/i);
      expect(src).not.toMatch(/\?"/);
    }
  });

  it("geometry: the ball rests on each top-face centre, where the CSS puts the columns", () => {
    for (let n = 1; n <= 9; n++) {
      expect(topCentre(n)).toEqual({ x: n * UNITS.run - 320, y: HEIGHT / 2 - n * UNITS.rise, z: 0 });
    }
    // The CSS places column n's centre at x = n * 64 - 320 and y = 153 - n * 17, with height n * 34.
    expect(climbCss).toContain("transform: translate3d(calc((var(--n) * 64 - 320) * var(--u)), calc((153 - var(--n) * 17) * var(--u)), 0);");
    expect(climbCss).toContain("--colh: calc(var(--n) * 34 * var(--u));");
    expect(climbCss).toContain("--u: calc(100cqw / 720);");
    expect(SCENE).toEqual({ width: 720, height: 680 });
    expect(climbCss).toContain("aspect-ratio: 720 / 680;");
    expect(climbCss).toContain("perspective: 1600px;");
    expect(UNITS).toEqual({ run: 64, rise: 34, depth: 112 });
    expect(BALL_RADIUS).toBe(7);
    expect(climbCss).toMatch(/\.climb-ball \{[^}]*width: calc\(14 \* var\(--u\)\);[^}]*transform-origin: 50% 100%;/);
    expect(motion).toContain("timeline.set(ball, { x: px(top1.x), y: px(top1.y), z: 0,");
    expect(motion).toContain(".to(ball, { x: px(to.x), y: px(to.y), duration: CLIMB_TIMING.down");
  });

  it("views: the default, a true side profile, the opposite corner, then the default again; turns of 45, 45 and 90 degrees", () => {
    const v = CLIMB_VIEWS;
    expect(v[1]).toEqual({ azimuth: 45, elevation: ISO_ELEVATION });
    expect(v[2]).toEqual({ azimuth: 0, elevation: 14 });
    expect(v[3]).toEqual({ azimuth: -45, elevation: 38 });
    expect(v.final).toEqual(v[1]);
    expect([turnAngle(v[1], v[2]), turnAngle(v[2], v[3]), turnAngle(v[3], v.final)]).toEqual([45, 45, 90]);
    expect([viewForBand(1), viewForBand(2), viewForBand("final")]).toEqual([v[2], v[3], v.final]);
    expect([viewBefore(1), viewBefore(2), viewBefore("final")]).toEqual([v[1], v[2], v[3]]);
    // Azimuth 0 is rotateY(0deg): the front faces, translateZ(56 units) with no turn of their own,
    // face the viewer square-on, and x (the climb) runs left to right as y rises.
    expect(climbCss).toMatch(/\.climb-face--front \{\s*transform: translateZ\(calc\(56 \* var\(--u\)\)\);/);
    expect(topCentre(9).x).toBeGreaterThan(topCentre(1).x);
    expect(topCentre(9).y).toBeLessThan(topCentre(1).y);
  });

  it("turns the ball and the labels back by exactly the object's turn, in the same tweens, so they face the viewer", () => {
    expect(TURN_EASE).toBe("sine.inOut");
    expect(motion).toMatch(
      /const turn = \{ duration, ease: TURN_EASE \};\s*timeline\.to\(object, \{ rotationY: view\.azimuth, \.\.\.turn \}, at\);\s*timeline\.to\(tilt, \{ rotationX: -view\.elevation, \.\.\.turn \}, at\);\s*timeline\.to\(\[ball, \.\.\.cards\], \{ rotationY: -view\.azimuth, rotationX: view\.elevation, \.\.\.turn \}, at\);\s*timeline\.to\(stems, \{ rotationY: -view\.azimuth, \.\.\.turn \}, at\);/,
    );
    expect(motion).toContain("timeline.set([ball, ...cards], { rotationY: -first.azimuth, rotationX: first.elevation }, 0);");
    expect(motion).toContain("timeline.set(stems, { rotationY: -first.azimuth }, 0);");
    // Turns happen only in glides: no other tween touches the rotations of the object, tilt, ball or labels.
    expect(motion.match(/rotationY:/g)).toHaveLength(6);
    expect(motion.match(/rotationX: -?\w/g)).toHaveLength(5); // tilt and ball+cards at the start and in glides, and the flat contact shadow
    // Static and rise: the same counter-turn at the default view, in CSS.
    expect(climbCss).toMatch(/\.climb-label-card \{\s*top: calc\(-44 \* var\(--u\)\);\s*transform: rotateY\(-45deg\) rotateX\(35\.26deg\);/);
    expect(climbCss).toMatch(/\.climb-label-stem \{\s*top: 0;\s*transform: rotateY\(-45deg\);/);
  });

  it("labels each group above its middle column, from CLIMB_BANDS, readable, decorative, one at a time in the pin", () => {
    expect(LABEL_STEPS).toEqual([2, 5, 8]);
    expect(LABEL_RISE).toBe(44);
    for (const band of [0, 1, 2] as const) {
      const foot = labelFoot(band);
      expect(foot).toEqual({ x: topCentre(LABEL_STEPS[band]).x, y: topCentre(LABEL_STEPS[band]).y, z: LABEL_DEPTH });
      expect(climbCss).toMatch(new RegExp(`\\[data-climb-label="${band + 1}"\\] \\{\\s*--lx: ${foot.x};\\s*--ly: ${foot.y};`));
      expect(html).toContain(`<div aria-hidden="true" class="climb-label" data-climb-label="${band + 1}">`);
      expect(html).toContain(`<span class="climb-label-range">${bandRange(band)}</span><span class="climb-label-name">${CLIMB_BANDS[band].name}</span>`);
    }
    expect(climbCss).toContain(`transform: translate3d(calc(var(--lx) * var(--u)), calc(var(--ly) * var(--u)), calc(${LABEL_DEPTH} * var(--u)));`);
    expect(climbCss).toContain(`height: calc(${LABEL_RISE} * var(--u));`);
    // Names come from CLIMB_BANDS only.
    expect(component).toContain("{CLIMB_BANDS[band].name}");
    // Ink on a canvas plate, at least 13px.
    expect(climbCss).toMatch(/\.climb-label-plate \{[^}]*background: var\(--color-canvas\);\s*color: var\(--color-ink\);/);
    for (const m of climbCss.matchAll(/\.climb-label-(?:range|name) \{[^}]*font-size: max\((\d+)px/g)) expect(Number(m[1])).toBeGreaterThanOrEqual(13);
    // In the pin: the first label from the start, the next as its turn finishes, the last out as the final turn starts.
    expect(motion).toContain("labels.forEach((label, i) => timeline.set(label, { opacity: i === 0 ? 1 : 0 }, 0));");
    expect(motion).toContain("timeline.to(labels[leaving]!, { opacity: 0, duration: CLIMB_TIMING.label }, beat.at);");
    expect(motion).toContain("timeline.to(arriving, { opacity: 1, duration: CLIMB_TIMING.label }, beat.at + beat.duration - CLIMB_TIMING.label);");
    // Opacity only on the stem and the card (2D inside), never on the label that holds them.
    expect(motion).toContain("const labels = [0, 1, 2].map((i) => [cards[i]!, stems[i]!]);");
    expect(motion).not.toMatch(/data-climb-label"|\[data-climb-label\]/);
  });

  it("animates only transform and opacity (and the rows' two variables), with no onUpdate", () => {
    const allowed = new Set(["x", "y", "z", "rotation", "rotationX", "rotationY", "scale", "scaleX", "scaleY", "opacity", "duration", "ease", "clearProps", '"--climb-row-ink"', '"--climb-row-rule"']);
    const keys = [...motion.matchAll(/\.(?:to|set|from)\(\s*[^,]+,\s*\{([^}]*)\}/g)].flatMap((m) => [...m[1]!.matchAll(/(?:^|,)\s*("?[\w-]+"?)\s*:/g)].map((k) => k[1]!));
    expect(keys.length).toBeGreaterThan(20);
    for (const k of keys) expect(allowed, k).toContain(k);
    for (const spread of [SQUASH, SHADOW_AT_APEX]) for (const k of Object.keys(spread)) expect(allowed).toContain(k);
    expect(motion).toContain('{ "--climb-row-ink": 1, "--climb-row-rule": 1 }');
  });

  it("chooses pin on wide screens with a fine pointer, a one-time rise elsewhere, and static without motion or GSAP", () => {
    expect(climbMode({ motion: true, fine: true, wide: true, failed: false })).toBe("pin");
    expect(climbMode({ motion: true, fine: false, wide: true, failed: false })).toBe("rise");
    expect(climbMode({ motion: true, fine: true, wide: false, failed: false })).toBe("rise");
    expect(climbMode({ motion: false, fine: true, wide: true, failed: false })).toBe("static");
    expect(climbMode({ motion: true, fine: true, wide: true, failed: true })).toBe("static");
    expect(CLIMB_WIDE_QUERY).toBe("(min-width: 1024px) and (min-height: 700px)");
    expect(motion).toMatch(/\.catch\(\(\) => \{\s*if \(!cancelled\) setFailed\(true\);/);
  });

  it("pins over four reserved screens, with the settings that keep the page from jumping", () => {
    expect(PIN_SCREENS).toBe(4);
    expect(motion).toMatch(/pin: el,\s*pinSpacing: false,\s*start: "center center",\s*end: \(\) => `\+=\$\{space\.offsetHeight\}`,\s*scrub: true,\s*invalidateOnRefresh: true,/);
    expect(component).toMatch(/\{mode === "pin" && <div ref=\{reserve\} \{\.\.\.\{ \[CLIMB_RESERVE_ATTR\]: "" \}\} aria-hidden="true" className="h-\[400vh\]" \/>\}\s*<\/section>/);
    expect(motion).toMatch(/ScrollTrigger\.refresh\(\);\s*const touched = [^\n]*\n\s*undo = \(\) => \{\s*timeline\.scrollTrigger\?\.kill\(true\);\s*timeline\.kill\(\);\s*gsap\.set\(touched, \{ clearProps: "all" \}\);\s*ScrollTrigger\.refresh\(\);/);
    // Sizes follow the scene's width on every refresh.
    expect(motion).toContain("const px = (units: number) => () => (units * scene.clientWidth) / SCENE.width;");
  });

  it("pins a bigger scene beside a narrow text column, with tighter padding and rows, in pin mode only", () => {
    expect(component).toContain('mode === "pin" ? "lg:grid-cols-[minmax(320px,380px)_minmax(0,1fr)] py-8" : "lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] py-16 md:py-24"');
    expect(component).toContain('mode === "pin" ? "py-2" : "py-4"');
    expect(component).toContain('mode === "pin" ? "mt-6" : "mt-8"');
    expect(html).toMatch(/<div class="page-shell grid items-center gap-10 lg:gap-16 lg:grid-cols-\[minmax\(0,1fr\)_minmax\(0,1\.1fr\)\] py-16 md:py-24">/);
    expect(html).toContain('<ol data-climb-rows="" class="max-w-[440px] mt-8">');
    expect(html).not.toMatch(/91\.06vh|py-2\b/);
    // 91.06vh wide is 86vh high at the scene's 720 / 680 ratio; at most 900px wide.
    expect(renderToStaticMarkup(createElement(ClimbStaircase, { ball: true, pinned: true }))).toContain('class="climb-scene w-full max-w-[min(900px,91.06vh)]"');
    expect(91.06 * (SCENE.height / SCENE.width)).toBeCloseTo(86, 1);
    // Pinned: the scene's column is centred and moved right towards the middle of the free space;
    // static and rise keep it at the column's end. The heading is capped at 44px.
    expect(component).toContain('cn("flex justify-center", mode === "pin" ? "climb-shift" : "lg:justify-end")');
    expect(html).toContain('<div class="flex justify-center lg:justify-end">');
    expect(html).not.toContain("climb-shift");
    expect(climbCss).toMatch(/@media \(min-width: 1024px\) \{\s*\[data-climb-mode="pin"\] \.climb-shift \{\s*transform: translateX\(max\(0px, \(100vw - var\(--container-page\)\) \/ 4 - 14px\)\);/);
    expect(climbCss).toMatch(/\[data-climb-mode="pin"\] \.climb-heading \{\s*font-size: min\(var\(--text-display-2\), 44px\);/);
    expect(html).toContain('<h2 id="climb-heading" class="climb-heading display-md">');
    // The shift at 1911px is half of (the space outside the 1200px shell, 355.5 + 36, minus the 64px gap).
    const shift = (w: number) => Math.max(0, (w - 1200) / 4 - 14);
    expect(shift(1911)).toBeCloseTo(((1911 - 1200) / 2 + 36 - 64) / 2, 6);
    expect(shift(1024)).toBe(0);
  });

  it("tells the story in order, holds the view during hops, and turns gently", () => {
    const { beats, total } = climbSchedule();
    expect(beats.map((b) => (b.kind === "hop" ? b.step : `glide ${b.to}`))).toEqual([2, 3, "glide 1", 4, 5, 6, "glide 2", 7, 8, 9, "glide final"]);
    for (let i = 1; i < beats.length; i++) expect(beats[i]!.at).toBeGreaterThan(beats[i - 1]!.at);
    // Hops hold the view: each hop starts after the previous turn has ended, and no turn starts inside a hop.
    for (let i = 1; i < beats.length; i++) {
      const prev = beats[i - 1]!;
      expect(beats[i]!.at).toBeCloseTo(prev.at + (prev.kind === "glide" ? prev.duration : CLIMB_TIMING.hop), 6);
    }
    const landing = 0.2 + CLIMB_TIMING.up + CLIMB_TIMING.down;
    expect(CLIMB_TIMING.settle).toBeLessThan(landing);
    expect(landing + 2 * CLIMB_TIMING.squash).toBeLessThanOrEqual(CLIMB_TIMING.hop);
    expect(motion).toContain("timeline.to(accents, { opacity: 1, duration: CLIMB_TIMING.accent }, land - 0.1)");
    expect(HOP_HEIGHT).toBe(24);
    for (const s of CLIMB_SCATTER) expect(Math.abs(s.rotation)).toBeLessThanOrEqual(6);
    // Unbuilt columns are invisible until they settle (they still arrive with the scatter).
    expect(CLIMB_START_OPACITY).toBe(0);
    expect(CLIMB_TIMING.glide).toBe(4);
    expect(CLIMB_TIMING.hop).toBe(1.5);
    expect(glideUnits(CLIMB_VIEWS[3], CLIMB_VIEWS.final)).toBe(8);
    // On a 900px-high screen: a hop under 400px of scroll, a 45-degree turn about 500 to 600px, and no
    // turn faster than 12 degrees per 100px of scroll.
    const pxPerUnit = (PIN_SCREENS * 900) / total;
    expect(CLIMB_TIMING.hop * pxPerUnit).toBeLessThan(400);
    expect(CLIMB_TIMING.glide * pxPerUnit).toBeGreaterThan(500);
    for (const b of beats) {
      if (b.kind !== "glide") continue;
      const degrees = turnAngle(viewBefore(b.to), viewForBand(b.to));
      expect((degrees / (b.duration * pxPerUnit)) * 100, `turn to ${b.to}`).toBeLessThanOrEqual(12);
    }
  });

  it("dims columns outside the current group on their skins only, never on an element with 3D children", () => {
    expect(DIMMED).toBe(0.45);
    expect(motion).toMatch(/timeline\.to\(skinsOf\(column\), \{ opacity: skinOpacity\(i \+ 1, beat\.to\)/);
    expect(motion).toContain('column.querySelectorAll<HTMLElement>("[data-climb-face]")');
    // The groups that move, and the tilt and object, never get an opacity.
    expect(motion).not.toMatch(/\.(?:to|set|from)\((?:column|tilt|object|columns),\s*\{[^}]*opacity/);
    expect(css).toMatch(/\.climb-row \{\s*position: relative;\s*color: color-mix\(in srgb, var\(--color-ink\) calc\(var\(--climb-row-ink, 1\) \* 100%\), var\(--color-muted\)\);/);
  });

  it("keeps every gradient and shadow in the shading block, so turning shading off leaves flat tokens", () => {
    expect(CLIMB_SHADED).toBe(true);
    expect(flat).not.toContain("data-climb-shaded");
    const shaded = rules.filter((r) => /gradient|shadow/i.test(r.body));
    expect(shaded.length).toBeGreaterThanOrEqual(10);
    for (const r of shaded) for (const sel of r.selector.split(",")) expect(sel.trim(), sel).toMatch(/^\[data-climb-shaded\] /);
    // Without the attribute, every fill of the climb is a single token.
    for (const r of rules.filter((r) => !r.selector.startsWith("[data-climb-shaded]"))) expect(r.body, r.selector).not.toMatch(/gradient|shadow|color-mix\(in srgb, var\(--color-(?!ink\) calc)/);
    expect(climbCss).not.toMatch(/box-shadow|filter|blur|drop-shadow|#[0-9a-f]{3,8}\b|rgba?\(/i);
    expect(component).toContain("export const CLIMB_SHADED = true;");
  });

  it("on small screens and touch, a picked row dims the other groups in 150 ms, instantly with reduced motion", () => {
    expect(css).toMatch(/\[data-climb-focus\] \[data-climb-face\] \{\s*opacity: 0\.35;/);
    expect(css).toMatch(/@media screen and \(prefers-reduced-motion: no-preference\) \{\s*\[data-climb-mode="rise"\] \[data-climb-face\] \{\s*transition: opacity 150ms var\(--ease-out\);/);
    expect(component).toContain('document.addEventListener("click", clear);');
    for (const src of [component, motion]) expect(src).not.toMatch(/mouse\w*|["']pointer\w*["']|["']touch\w*["']|\b(client|page|screen|offset|movement)[XY]\b/);
  });

  it("rises each column once in under 400 ms on small screens and touch, and never loops or idles", () => {
    expect(CLIMB_RISE.durationS).toBeLessThan(0.4);
    expect(motion).toMatch(/scrollTrigger: \{ trigger: column, start: "top 92%", once: true \}/);
    for (const src of [outsideBands, geometry, motion]) expect(src).not.toMatch(/repeat|yoyo|setTimeout|setInterval|requestAnimationFrame|onUpdate|snap/);
  });

  it("draws the same final view on its own", () => {
    const alone = renderToStaticMarkup(createElement(ClimbStaircase));
    expect(html.endsWith(`${alone}</div></div></section>`)).toBe(true);
  });
});
