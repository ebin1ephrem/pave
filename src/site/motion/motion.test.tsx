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
import { ROADMAP_SHADED, ROADMAP_TOKENS, Roadmap, RoadmapObject, stepNumber } from "@/site/components/roadmap";
import {
  ANSWERED,
  BLOCKS,
  BOX,
  CAMERA,
  CENTRED,
  ENDLINE,
  FADE,
  FINAL,
  MIDLINE,
  NOTCH,
  OVERRIDDEN,
  PERSPECTIVE as ROADMAP_PERSPECTIVE,
  POSES,
  REVIEWED,
  SIDES,
  STEP,
  TAG,
  TARGET,
  THREAD,
  TIER,
  TIMES,
  TOTAL,
  VERDICTS,
  WEAKEST,
  cameraAt,
  finalPoints,
  hull,
  polygonMeetsRect,
  slabAt,
  project as projectModel,
  reachAt,
  sineInOut,
  stepStart,
  textOpacity,
  type Camera,
  type Rect,
} from "@/site/components/roadmap-geometry";
import {
  PIN_SCREENS as ROADMAP_PIN_SCREENS,
  ROADMAP_RISE,
  ROADMAP_TOP,
  ROADMAP_WIDE_QUERY,
  TEXT_SHIFT,
  TURN_EASE as ROADMAP_TURN_EASE,
  roadmapLayout,
} from "./roadmap-motion";
import Home, { DOES, DOES_HEADING, STEPS, STEPS_HEADING } from "@/site/pages/home";
import { PROOF_ONLY_LINE } from "@/site/config";
import { HOME_SCORING_LINE } from "@/site/stage-detail-content";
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

  it("is used on the home hero and one section heading only, and the line is mounted once in the site layout", () => {
    const home = read(join(SRC, "site", "pages", "home.tsx"));
    // The third ("One assessment, repeated three times...") is now the roadmap's closing caption, not a heading.
    expect(home.match(/<LineReveal\b/g)).toHaveLength(2);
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

/** Static imports of a source file, resolved to files ("gsap" and other packages stay as names). */
function staticImports(file: string): string[] {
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

  it("no app file reaches GSAP or src/site/motion through its imports", () => {
    const offenders: string[] = [];
    for (const r of roots) {
      for (const f of reachable(r)) {
        if (f === "gsap" || f.startsWith("gsap/") || rel(f).startsWith("src/site/motion/")) offenders.push(`${rel(r)} -> ${f.startsWith("gsap") ? f : rel(f)}`);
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
    for (const name of ["thread-line.tsx", "line-reveal.tsx", "climb-motion.tsx", "roadmap-motion.tsx"]) {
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

describe("The roadmap (home page)", () => {
  const props = { heading: STEPS_HEADING, steps: STEPS, caption: DOES_HEADING, items: DOES };
  const html = renderToStaticMarkup(createElement(Roadmap, props));
  const flat = renderToStaticMarkup(createElement(Roadmap, { ...props, shaded: false }));
  const figure = renderToStaticMarkup(createElement(RoadmapObject));
  const page = renderToStaticMarkup(createElement(MemoryRouter, null, createElement(Home)));
  const component = read(join(SRC, "site", "components", "roadmap.tsx"));
  const geometry = read(join(SRC, "site", "components", "roadmap-geometry.ts"));
  const motion = read(join(MOTION_DIR, "roadmap-motion.tsx")).replace(/\r\n/g, "\n");
  const css = read(join(SRC, "index.css")).replace(/\r\n/g, "\n");
  const roadmapCss = css.slice(css.indexOf("/* The roadmap (src/site/components/roadmap.tsx)"), css.indexOf("@media (prefers-reduced-motion: reduce)"));
  const rules = [...roadmapCss.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ selector: m[1]!.replace(/\/\*[\s\S]*?\*\//g, "").trim(), body: m[2]! }));
  const body = (selector: string) => rules.find((r) => r.selector === selector)?.body ?? "";
  const u = (v: number) => `calc(${v} * var(--u))`;

  /** The words exactly as the two blocks had them before the journey (home.tsx at commit 4b37168). */
  const OLD = {
    steps: "From invitation to report in five steps.",
    does: "One assessment, repeated three times, with evidence attached.",
    stepItems: [
      ["Set up the program.", "Add your startups and invite founders by email."],
      ["Open the Benchmark.", "Founders answer and upload evidence. They can save and return."],
      ["Review the evidence.", "Accept it, mark it weak, or ask for more. Override a stage if you disagree, with a written reason."],
      ["Plan the next 90 days.", "Each startup gets a short plan weighted to its weakest dimension."],
      ["Repeat at Midline and Endline.", "PAVE carries earlier evidence forward and reports the change from first to last."],
    ],
    doesItems: [
      ["Founders complete a structured assessment.", "Six short sections. Plain-language answer choices. An evidence slot on every question."],
      ["PAVE places each venture on a stage.", PROOF_ONLY_LINE],
      ["Managers see the whole cohort.", "Stage by dimension for every startup, the evidence behind it, and a list of what is still missing."],
    ],
  };
  const words = [OLD.steps, OLD.does, ...OLD.stepItems.flat(), ...OLD.doesItems.flat()];
  const count = (hay: string, needle: string) => hay.split(needle).length - 1;

  /** The pinned stage at a viewport (px): the page shell's width, below the floating header, a one-line
      heading row, the scene in the rest. */
  const stageAt = (vw: number, vh: number) => {
    const width = Math.min(vw, 1200) - 72;
    const heading = Math.min(Math.min(Math.max(30, 0.04 * vw), 54), 0.035 * vw, 40);
    const row = Math.max(heading * 1.1, 46);
    const height = vh - ROADMAP_TOP - 2 * 16 - row - 12;
    return { width, height, heading, unit: Math.min(width / BOX.width, height / BOX.height) };
  };
  const VIEWPORTS = [
    [1024, 700],
    [1024, 768],
    [1280, 700],
    [1280, 800],
    [1440, 900],
    [1900, 910],
  ] as const;
  /** Estimated text heights (px): greedy wrapping with wide average glyphs, so real text is no taller. */
  const wrap = (text: string, font: number, width: number) => {
    let lines = 1;
    let line = 0;
    for (const w of text.split(" ")) {
      const ww = w.length * font * 0.55;
      if (line === 0) line = ww;
      else if (line + font * 0.28 + ww <= width) line += font * 0.28 + ww;
      else {
        lines++;
        line = ww;
      }
    }
    return lines;
  };
  const scoring = HOME_SCORING_LINE.length > PROOF_ONLY_LINE.length ? HOME_SCORING_LINE : PROOF_ONLY_LINE;
  const blockHeight = (block: number, column: number) => {
    if (block <= 5) {
      const [title, copy] = OLD.stepItems[block - 1]!;
      const text = column - 44;
      return Math.max(32, wrap(title!, 16, text) * 16 * 1.3 + 6 + wrap(copy!, 14, text) * 14 * 1.55);
    }
    const bodies = [OLD.doesItems[0]![1]!, scoring, OLD.doesItems[2]![1]!];
    return wrap(OLD.does, 18, column) * 18 * 1.25 + 14 + OLD.doesItems.reduce((sum, [t], i) => sum + wrap(t!, 14, column) * 14 * 1.3 + 4 + wrap(bodies[i]!, 13, column) * 13 * 1.5, 0) + 2 * 12;
  };
  const TEXT_WIDTH = 0.21;
  type Size = { width: number; height: number; unit: number };
  /** Where the model lands in a scene (px), from its centre. */
  const screen = (camera: Camera, points: ReturnType<typeof finalPoints>, size: Size) =>
    points.map((p) => {
      const q = projectModel(p, camera);
      return { x: size.width / 2 + q.x * size.unit, y: size.height / 2 + q.y * size.unit };
    });

  it("keeps the words exactly as before, each once on the page, and adds none", () => {
    expect(STEPS_HEADING).toBe(OLD.steps);
    expect(DOES_HEADING).toBe(OLD.does);
    expect(STEPS.map((s) => [s.title, s.body])).toEqual(OLD.stepItems);
    expect(DOES.map((d) => [d.title, d.body])).toEqual(OLD.doesItems);
    const pageText = textOf(page);
    for (const text of [...words, "See how it works"]) expect(count(pageText, text), text).toBe(1);
    const start = page.indexOf('<section aria-labelledby="roadmap-heading"');
    const section = page.slice(start, page.indexOf("</section>", start));
    const steps = OLD.stepItems.map(([t, b], i) => `${stepNumber(i)}${t}${b}`).join("");
    expect(textOf(section)).toBe(`${OLD.steps}See how it works${steps}${OLD.does}${OLD.doesItems.flat().join("")}`);
    // The roadmap's own files hold no words and no stage wording; the model has no text at all.
    for (const src of [component, geometry, motion, roadmapCss]) {
      for (const text of words) expect(src.includes(text), text).toBe(false);
      expect(src).not.toMatch(/\b(Explore|Validate|Scale)\b/);
      expect(src).not.toMatch(/\blevels?\b/i);
    }
    expect(textOf(figure)).toBe("");
    expect(figure).not.toMatch(/<text|<title|<desc|<foreignObject/);
  });

  it("is two real ordered lists in reading order, with the model hidden and nothing said twice", () => {
    expect(html).toMatch(/^<section aria-labelledby="roadmap-heading"[^>]*><div[^>]*><div[^>]*><h2 id="roadmap-heading"/);
    expect(html.match(/<ol class="roadmap-steps">/g)).toHaveLength(1);
    expect([...html.matchAll(/<li class="roadmap-block" data-roadmap-block="(\d)">/g)].map((m) => m[1])).toEqual(["1", "2", "3", "4", "5"]);
    expect(html).toMatch(/<div role="group" aria-labelledby="roadmap-caption" class="roadmap-block roadmap-closing" data-roadmap-block="6"><div class="roadmap-text" data-roadmap-text=""><p id="roadmap-caption" class="roadmap-caption">/);
    expect(html.match(/<ol class="roadmap-items">/g)).toHaveLength(1);
    for (const [t] of OLD.doesItems) expect(html).toContain(`<h3 class="roadmap-item-title">${t}</h3>`);
    for (const [t] of OLD.stepItems) expect(html).toContain(`<p class="roadmap-title">${t}</p>`);
    expect(html.match(/aria-hidden="true"/g)).toHaveLength(1);
    expect(html).toContain('<div aria-hidden="true" class="roadmap-object" data-roadmap-object="">');
    expect(html.indexOf('class="roadmap-object"')).toBeLessThan(html.indexOf('class="roadmap-steps"'));
    // The text is never removed from the page: no display: none and no visibility on the text.
    for (const r of rules.filter((r) => /roadmap-(block|text|steps|closing|caption|items|title|copy|chip|item)/.test(r.selector))) expect(r.body, r.selector).not.toMatch(/display: none|visibility/);
    const home = read(join(SRC, "site", "pages", "home.tsx"));
    expect(home.indexOf("<Roadmap")).toBeGreaterThan(home.indexOf("{/* Problem */}"));
    expect(home.indexOf("<Roadmap")).toBeLessThan(home.indexOf("{/* Framework */}"));
  });

  it("leaves nothing of the journey or the flat plates behind, and no six-faced boxes anywhere (the word is grepped for)", () => {
    for (const f of ["components/journey.tsx", "components/journey-geometry.ts", "motion/journey-motion.tsx"]) expect(existsSync(join(SRC, "site", f)), f).toBe(false);
    const all = (dir: string): string[] =>
      readdirSync(dir).flatMap((name) => {
        const p = join(dir, name);
        return statSync(p).isDirectory() ? all(p) : /\.(ts|tsx|css)$/.test(name) ? [p] : [];
      });
    const sources = all(SRC);
    expect(sources.length).toBeGreaterThan(50);
    expect(sources.filter((p) => /cub[e]/i.test(read(p))).map(rel)).toEqual([]);
    expect(sources.filter((p) => !/\.test\./.test(p) && /journey/i.test(read(p))).map(rel)).toEqual([]);
    for (const src of [component, geometry, motion, roadmapCss]) expect(src).not.toMatch(/roadmap-(plate|ring|spoke|profile|tab|tier|dot|layer)\b/);
  });

  it("builds the model from hexagonal prisms only: a top and six sides each, three tones, under 400 elements", () => {
    const elements = figure.match(/<(?!\/)[a-z]+/g)!.length;
    expect(elements).toBeLessThan(400);
    expect(elements).toBeGreaterThan(250);
    const prisms = [...figure.matchAll(/<div class="rp-prism rp-(\w+)"[^>]*>((?:<i [^>]*><\/i>){6})<svg class="[^"]*rp-top"[^>]*><polygon[^>]*><\/polygon><\/svg><\/div>/g)];
    expect(figure.match(/class="rp-prism /g)).toHaveLength(prisms.length);
    // The base, 6 columns, 6 cells, the target, 3 ramp steps, and two outlined tiers of 7.
    expect(prisms).toHaveLength(1 + 6 + 6 + 1 + 3 + 14);
    for (const [, look, sides] of prisms) {
      expect(["solid", "lime", "ghost", "target"]).toContain(look);
      expect([...sides!.matchAll(/rp-side-(\d)/g)].map((m) => m[1])).toEqual(["0", "1", "2", "3", "4", "5"]);
      expect([...sides!.matchAll(/rp-(mid|dark)"/g)].map((m) => m[1])).toEqual(["dark", "mid", "dark", "mid", "dark", "mid"]);
    }
    // Six sides stood round the centre, 60 degrees apart, at the apothem.
    for (let k = 0; k < 6; k++) expect(body(`.rp-side-${k}`)).toBe(`\n    transform: ${k ? `rotate(${60 * k}deg) ` : ""}translateY(calc(var(--r) * 0.866 * var(--u))) rotateX(-90deg);\n  `);
    expect(body(".rp-top")).toContain("transform: translateZ(calc(var(--h) * var(--u)));");
    expect(body(".rp-top polygon")).toContain("fill: var(--rp-lit);");
    // The tones: lit top, mid and dark sides, set only in the shading block (flat without it).
    expect(body(".rp-solid")).toMatch(/--rp-lit: var\(--color-canvas\);\s*--rp-mid: var\(--color-canvas\);\s*--rp-dark: var\(--color-canvas\);/);
    expect(body("[data-roadmap-shaded] .rp-solid")).toMatch(/--rp-mid: color-mix\(in srgb, var\(--color-ink\) 6%, var\(--color-subtle\)\);\s*--rp-dark: color-mix\(in srgb, var\(--color-ink\) 14%, var\(--color-subtle\)\);/);
    expect(body("[data-roadmap-shaded] .rp-lime")).toMatch(/--rp-mid: color-mix\(in srgb, var\(--color-ink\) 10%, var\(--color-accent\)\);/);
    expect(body("[data-roadmap-shaded] .rp-ground")).toContain("radial-gradient(");
  });

  it("renders the final frame when motion is off: the CSS is the end of the story, with no inline styles on anything animated", () => {
    expect(html).toContain('data-roadmap-mode="static"');
    expect(html).toContain('data-roadmap-shaded=""');
    expect(html).not.toContain("data-roadmap-reserve");
    // Inline styles are places and sizes only, and never on an element the timeline animates.
    const styled = [...figure.matchAll(/<(\w+) ([^>]*)style="([^"]*)"/g)];
    expect(styled.length).toBeGreaterThan(40);
    for (const m of styled) {
      expect(m[1], m[0]).toBe("div");
      expect(m[2], m[0]).toMatch(/class="rp-(at|prism)\b/);
      expect(m[0], m[0]).not.toMatch(/data-rp="(?!target)|data-rp-(cell|tag|stretch|slab|ramp|ghost)=/);
      expect(m[3], m[0]).toMatch(/^(--r:[\d.]+;--h:[\d.]+;?)?(transform:translate3d\(calc\(-?[\d.]+ \* var\(--u\)\), calc\(-?[\d.]+ \* var\(--u\)\), calc\(-?[\d.]+ \* var\(--u\)\)\)( rotateX\(-90deg\))?)?$/);
    }
    // The camera: the closing pose beside the text when pinned, centred in its own box otherwise.
    const cam = (c: Camera) => `transform: translate3d(${u(c.x)}, ${u(c.y)}, ${u(c.z)}) rotateX(${c.tilt}deg);`;
    expect(body(".rp-camera")).toContain(cam(CENTRED));
    expect(body('[data-roadmap-layout="pin"] .rp-camera')).toContain(cam(FINAL));
    expect(FINAL).toEqual(POSES[5]);
    expect(body(".rp-spin")).toContain(`transform: rotate(${FINAL.yaw}deg);`);
    expect(body('[data-rp="solid"]')).toContain(`transform: translate3d(${u(2 * TIER.x)}, 0, ${u(2 * TIER.z)});`);
    expect(body('[data-rp-ghost="2"]')).toContain(`transform: translate3d(${u(TIER.x)}, 0, ${u(TIER.z)});`);
    ENDLINE.forEach((n, i) => expect(body(`[data-rp-stretch="${i}"]`)).toContain(`transform: scaleY(${n});`));
    expect(body(".rp-thread")).toContain(`top: ${u(-THREAD.length)};`);
    expect(body(".rp-thread")).toContain(`transform: rotate(${THREAD.angle}deg);`);
    expect(body(".rp-view")).toMatch(new RegExp(`--u: min\\(100cqw / ${BOX.width}, 100cqh / ${BOX.height}\\);[\\s\\S]*perspective: calc\\(${ROADMAP_PERSPECTIVE} \\* var\\(--u\\)\\);`));
    expect(body(".roadmap-object")).toContain(`aspect-ratio: ${BOX.width} / ${BOX.height};`);
    // Gone by the final frame: the cohort, the invitations, the ramp, the target, the slab sent back.
    expect(body(".rp-hidden")).toContain("opacity: 0;");
    expect(figure).toMatch(/data-rp-cell="1"><div class="rp-prism rp-solid"[^>]*>(<i class="rp-face rp-hidden[^>]*><\/i>){6}<svg class="rp-face rp-hidden/);
    expect(figure).toContain('<svg class="rp-face rp-tag rp-hidden" data-rp-tag="0"');
    expect(figure).toMatch(/data-rp="target"><i class="rp-face rp-hidden/);
    expect(figure.match(/data-rp-ramp="\d"><div class="rp-prism rp-lime"[^>]*><i class="rp-face rp-hidden/g)).toHaveLength(3);
    VERDICTS.forEach((v, i) => {
      const start = figure.indexOf(`data-rp-slab="${i}"`);
      const slab = figure.slice(start, figure.indexOf("</div>", start));
      const shown = [...slab.matchAll(/class="([^"]*)" data-rp-face="(\w+)"/g)].filter((m) => !m[1]!.includes("rp-hidden")).map((m) => m[2]);
      expect(shown, v).toEqual(v === "accepted" ? ["lime"] : v === "weak" ? ["hollow"] : []);
    });
    expect(body('[data-rp-verdict="weak"]')).toContain("transform: translateY(calc(6 * var(--u)));");
    // Only the pinned layout hides text, and only until GSAP takes over (block 1 shows).
    const hiding = rules.filter((r) => /opacity: 0/.test(r.body) && /roadmap-(block|text)/.test(r.selector));
    expect(hiding.map((r) => r.selector)).toEqual(['[data-roadmap-mode="pin"] .roadmap-block:not([data-roadmap-block="1"]) > .roadmap-text']);
  });

  it("acts out each step with the profile it describes", () => {
    // Answered; reviewed (weak down a notch, overridden up a notch); the weakest after review is the
    // front-left column; its plan reaches the target by the Endline, half way at the Midline.
    expect(REVIEWED[WEAKEST]).toBe(ANSWERED[WEAKEST] - 1);
    expect(REVIEWED[OVERRIDDEN]).toBe(ANSWERED[OVERRIDDEN] + 1);
    expect(VERDICTS[WEAKEST]).toBe("weak");
    expect(VERDICTS.filter((v) => v === "more")).toHaveLength(1);
    expect(Math.min(...REVIEWED)).toBe(REVIEWED[WEAKEST]);
    expect(REVIEWED.filter((n) => n === REVIEWED[WEAKEST])).toHaveLength(1);
    expect(ENDLINE[WEAKEST]).toBe(TARGET);
    expect(MIDLINE[WEAKEST]).toBeGreaterThan(REVIEWED[WEAKEST]!);
    expect(MIDLINE[WEAKEST]).toBeLessThan(TARGET);
    expect(NOTCH).toBeGreaterThan(10);
    // The lime line passes through the middle of the weakest column in all three tiers.
    const rad = (THREAD.angle * Math.PI) / 180;
    [REVIEWED, MIDLINE, ENDLINE].forEach((profile, k) => {
      const mid = { x: k * TIER.x, z: k * TIER.z + THREAD.z + (profile[WEAKEST]! * NOTCH) / 2 };
      const along = (mid.z - THREAD.z) / Math.cos(rad);
      expect(along, `tier ${k + 1}`).toBeGreaterThan(0);
      expect(along, `tier ${k + 1}`).toBeLessThanOrEqual(THREAD.length);
      expect(Math.abs(THREAD.x + along * Math.sin(rad) - (slabAt(WEAKEST).x + mid.x)), `tier ${k + 1}`).toBeLessThan(1);
    });
    // Each step's lines in the motion, in order.
    const story = [
      "// 1. The cohort rises",
      "timeline.to(cell, { z: 0,",
      "timeline.to(tag, { z: 0, opacity: 1,",
      "// 2. The others sink away",
      "timeline.to(base, { scale: 1,",
      "timeline.to(stretch, { scaleY: ANSWERED[i],",
      'timeline.to(face(slab, "neutral"), { opacity: 1,',
      "timeline.to(flag, { z: 0,",
      "// 3. The review",
      'timeline.to(face(slab, "lime"), { opacity: 1,',
      "timeline.to(slab, { y: 0,",
      'timeline.to(face(slabs[WEAKEST]!, "hollow"), { opacity: 1,',
      "timeline.to(stretches[WEAKEST]!, { scaleY: REVIEWED[WEAKEST],",
      "timeline.to(slabs[MORE]!, { y: px(EVIDENCE.floatY), z: px(EVIDENCE.floatZ), rotation: EVIDENCE.floatTurn,",
      "timeline.to(stretches[OVERRIDDEN]!, { scaleY: REVIEWED[OVERRIDDEN],",
      "timeline.to(slip, { z: 0,",
      "// 4. The plan",
      "timeline.to(dimmed, { opacity: DIMMED,",
      "timeline.to(faces(target!), { opacity: 1,",
      "timeline.to(ramp, { z: 0,",
      "// 5. Midline and Endline",
      "timeline.to(stretches[WEAKEST]!, { scaleY: ENDLINE[WEAKEST],",
      "timeline.to(ghostFaces, { opacity: 1,",
      "timeline.to(solid, { x: px(2 * TIER.x), z: px(2 * TIER.z * TIER_RISE),",
      "timeline.to(thread, { scaleY: 1, opacity: 1,",
      "// 6. The tiers settle",
      "timeline.to(solid, { z: px(2 * TIER.z),",
    ];
    let from = 0;
    for (const line of story) {
      const at = motion.indexOf(line, from);
      expect(at, line).toBeGreaterThan(-1);
      from = at;
    }
    expect(motion).toContain('import { CLIMB_WIDE_QUERY, DIMMED, climbMode, type ClimbMode } from "./climb-motion";');
  });

  it("gives every step its own camera, moved slowly: sine.inOut, yaw at most 12 degrees per 100px of scroll", () => {
    expect(ROADMAP_TURN_EASE).toBe("sine.inOut");
    expect(ROADMAP_PIN_SCREENS).toBeGreaterThanOrEqual(5);
    expect(POSES).toHaveLength(BLOCKS);
    for (let i = 1; i < POSES.length; i++) {
      const [a, b] = [POSES[i - 1]!, POSES[i]!];
      // Each pose differs from the last in tilt or dolly, and in yaw or pan.
      expect(a.tilt !== b.tilt || a.z !== b.z, `pose ${i + 1}`).toBe(true);
      expect(a.yaw !== b.yaw || a.x !== b.x, `pose ${i + 1}`).toBe(true);
    }
    // Step 1 high and wide; step 3 low beside the columns; step 4 closest; step 5 pulled back and lowered.
    expect(POSES[0]!.tilt).toBeLessThan(POSES[1]!.tilt);
    expect(POSES[0]!.z).toBeLessThan(POSES[1]!.z);
    expect(POSES[2]!.tilt).toBe(Math.max(...POSES.map((p) => p.tilt)));
    expect(POSES[3]!.z).toBe(Math.max(...POSES.map((p) => p.z)));
    expect(POSES[4]!.z).toBeLessThan(POSES[3]!.z);
    expect(POSES[4]!.tilt).toBeGreaterThan(POSES[3]!.tilt);
    // The fastest yaw, on the shortest screen: sine.inOut peaks at pi/2 times the average rate.
    const pxPerUnit = (ROADMAP_PIN_SCREENS * 700) / TOTAL;
    for (let i = 1; i < POSES.length; i++) {
      const peak = ((Math.PI / 2) * Math.abs(POSES[i]!.yaw - POSES[i - 1]!.yaw)) / (CAMERA.lead + CAMERA.tail);
      expect((peak / pxPerUnit) * 100, `turn into block ${i + 1}`).toBeLessThanOrEqual(12);
    }
    // And sampled: no 100px of scroll turns the model more than 12 degrees.
    const span = 100 / pxPerUnit;
    for (let t = 0; t + span <= TOTAL; t += span / 10) expect(Math.abs(cameraAt(t + span).yaw - cameraAt(t).yaw)).toBeLessThanOrEqual(12);
    // One tween moves the whole camera (pan, dolly, tilt) and one the yaw, both eased.
    expect(motion).toContain("const pose = (i: number) => ({ x: px(POSES[i]!.x), y: px(POSES[i]!.y), z: px(POSES[i]!.z), rotationX: POSES[i]!.tilt });");
    expect(motion).toMatch(/const move = \{ duration: CAMERA\.lead \+ CAMERA\.tail, ease: TURN_EASE \};\s*timeline\.to\(camera, \{ \.\.\.pose\(block - 1\), \.\.\.move \}, at - CAMERA\.lead\);\s*timeline\.to\(spin, \{ rotation: POSES\[block - 1\]!\.yaw, \.\.\.move \}, at - CAMERA\.lead\);/);
    expect(cameraAt(0)).toEqual(POSES[0]);
    expect(cameraAt(TOTAL)).toEqual(FINAL);
    expect(sineInOut(0)).toBe(0);
    expect(sineInOut(1)).toBe(1);
    expect(component).toMatch(/\{mode === "pin" && <div ref=\{reserve\} \{\.\.\.\{ \[ROADMAP_RESERVE_ATTR\]: "" \}\} aria-hidden="true" className="h-\[600vh\]" \/>\}\s*<\/section>/);
  });

  it("fills the stage at the final frame: at least 70% of the scene's height and 55% of its width", () => {
    for (const [vw, vh] of VIEWPORTS) {
      const size = stageAt(vw, vh);
      const p = screen(FINAL, finalPoints(), size);
      const xs = p.map((q) => q.x);
      const ys = p.map((q) => q.y);
      expect((Math.max(...xs) - Math.min(...xs)) / size.width, `${vw}x${vh} width`).toBeGreaterThanOrEqual(0.55);
      expect((Math.max(...ys) - Math.min(...ys)) / size.height, `${vw}x${vh} height`).toBeGreaterThanOrEqual(0.7);
    }
    // On its own (no motion, small screens) the same frame is centred in its box and inside it.
    const p = screen(CENTRED, finalPoints(), { width: BOX.width, height: BOX.height, unit: 1 });
    const [left, right, top, bottom] = [Math.min(...p.map((q) => q.x)), Math.max(...p.map((q) => q.x)), Math.min(...p.map((q) => q.y)), Math.max(...p.map((q) => q.y))];
    expect(Math.min(left, top, BOX.width - right, BOX.height - bottom)).toBeGreaterThan(10);
    expect(Math.abs(left + right - BOX.width)).toBeLessThan(40);
    expect(Math.abs(top + bottom - BOX.height)).toBeLessThan(40);
  });

  it("keeps the model inside the scene and clear of every block of text shown, at 800 points of the pin, at six screen sizes", () => {
    const GAP = 12;
    for (const [vw, vh] of VIEWPORTS) {
      const size = stageAt(vw, vh);
      const column = TEXT_WIDTH * size.width;
      const boxes: Rect[] = SIDES.map((side, i) => {
        const h = blockHeight(i + 1, column);
        const top = size.height / 2 - h / 2;
        return side === "left" ? { left: 0, right: column + GAP, top, bottom: top + h } : { left: size.width - column - GAP, right: size.width, top, bottom: top + h };
      });
      let samples = 0;
      let worst = Infinity;
      const meets: string[] = [];
      for (let i = 0; i <= 800; i++) {
        const t = (TOTAL * i) / 800;
        const outline = hull(screen(cameraAt(t), reachAt(t), size));
        for (const q of outline) worst = Math.min(worst, q.x, size.width - q.x, q.y, size.height - q.y);
        boxes.forEach((box, b) => {
          if (textOpacity(b + 1, t) > 0 && polygonMeetsRect(outline, box)) meets.push(`block ${b + 1} at ${t.toFixed(2)}`);
        });
        samples++;
      }
      expect(samples).toBe(801);
      expect(worst, `${vw}x${vh} inside the scene`).toBeGreaterThan(0);
      expect(meets, `${vw}x${vh}`).toEqual([]);
    }
    // At most one block shows at a time: the last fades out before the next fades in, on the other side.
    for (let i = 0; i <= 2400; i++) expect([1, 2, 3, 4, 5, 6].filter((b) => textOpacity(b, (TOTAL * i) / 2400) > 0).length).toBeLessThanOrEqual(1);
    expect(textOpacity(1, 0)).toBe(1);
    expect(textOpacity(6, TOTAL)).toBe(1);
    expect(SIDES).toEqual(["left", "right", "left", "right", "left", "right"]);
    expect(motion).toContain("timeline.to(texts[block - 2]!, { opacity: 0, y: -TEXT_SHIFT, duration: FADE.duration }, at - FADE.out);");
    expect(motion).toContain("timeline.to(texts[block - 1]!, { opacity: 1, y: 0, duration: FADE.duration }, at + FADE.in);");
    expect(FADE.out).toBeGreaterThan(FADE.duration);
    expect(TEXT_SHIFT).toBeLessThanOrEqual(16);
    expect(STEP * BLOCKS).toBe(TOTAL);
    expect(stepStart(6) + STEP).toBe(TOTAL);
  });

  it("fits the pinned stage in the window below the header at every size: one heading row, the scene in the rest, text of 13px or more in margins of 21%", () => {
    const sizes = [...roadmapCss.matchAll(/font-size: (\d+(?:\.\d+)?)px/g)].map((m) => Number(m[1]));
    expect(sizes.length).toBeGreaterThanOrEqual(6);
    for (const size of sizes) expect(size).toBeGreaterThanOrEqual(13);
    expect(TEXT_WIDTH).toBeLessThanOrEqual(0.24);
    expect(body('[data-roadmap-layout="pin"] .roadmap-block')).toContain(`width: ${TEXT_WIDTH * 100}%;`);
    for (const [vw, vh] of VIEWPORTS) {
      const size = stageAt(vw, vh);
      // The heading on one line beside the button.
      expect(OLD.steps.length * size.heading * 0.5 + 24 + 170, `${vw}x${vh} heading`).toBeLessThanOrEqual(size.width);
      expect(size.height, `${vw}x${vh} scene`).toBeGreaterThan(0.7 * vh);
      for (let b = 1; b <= 6; b++) expect(blockHeight(b, TEXT_WIDTH * size.width), `${vw}x${vh} block ${b}`).toBeLessThanOrEqual(size.height);
    }
    // Root cause of the real-browser bug: a 100vh stage pinned "center center" sat under the floating
    // header and lost its heading. The stage is the window less the header, capped, and pinned below it.
    expect(body('[data-roadmap-mode="pin"] .roadmap-stage')).toMatch(
      new RegExp(`--roadmap-top: ${ROADMAP_TOP}px;\\s*display: flex;\\s*height: calc\\(100vh - var\\(--roadmap-top\\)\\);\\s*max-height: calc\\(100vh - var\\(--roadmap-top\\)\\);\\s*flex-direction: column;`),
    );
    expect(ROADMAP_TOP).toBeGreaterThanOrEqual(72);
    expect(body('[data-roadmap-mode="pin"] .roadmap-heading')).toMatch(/font-size: min\(var\(--text-display-2\), 3\.5vw, 40px\);\s*white-space: nowrap;/);
    expect(body('[data-roadmap-layout="pin"] .roadmap-body')).toMatch(/position: relative;\s*min-height: 0;\s*flex: 1 1 auto;\s*margin-top: 12px;/);
    expect(body('[data-roadmap-layout="pin"] .roadmap-object')).toMatch(/position: absolute;\s*inset: 0;/);
    expect(component).toContain('mode === "pin" ? "py-4" : "py-16 md:py-24 xl:py-32"');
    expect(html).toMatch(/^<section [^>]*class="roadmap overflow-x-clip border-t border-line"/);
  });

  it("centres the model in its scene: the camera's own rule places it at the middle, no reset rule overrides that", () => {
    // Root cause of the model sitting in the top-left corner: the camera shared the reset rule
    // (top: 0; left: 0) of the parts inside it, which came later in the sheet and won.
    expect(body(".rp-camera")).toMatch(/position: absolute;\s*top: 50%;\s*left: 50%;\s*width: 0;\s*height: 0;\s*transform-style: preserve-3d;/);
    for (const r of rules) {
      const list = r.selector.split(",").map((x) => x.trim());
      if (list.includes(".rp-camera")) expect(list, r.selector).toEqual([".rp-camera"]);
      if (/\btop: 0;|\bleft: 0;/.test(r.body)) expect(r.selector).not.toMatch(/\.rp-camera\b/);
    }
    expect(body(".rp-view")).toMatch(/position: absolute;\s*inset: 0;[\s\S]*perspective-origin: 50% 50%;/);
    // The CENTRED pose puts the final frame's middle at the box's middle (to within 4%).
    const p = screen(CENTRED, finalPoints(), { width: BOX.width, height: BOX.height, unit: 1 });
    const xs = p.map((q) => q.x);
    const ys = p.map((q) => q.y);
    expect(Math.abs(Math.min(...xs) + Math.max(...xs) - BOX.width) / BOX.width).toBeLessThan(0.04);
    expect(Math.abs(Math.min(...ys) + Math.max(...ys) - BOX.height) / BOX.height).toBeLessThan(0.08);
  });

  it("draws the floor and what stands on it as two layers, so no face of the floor is ever sorted over a column", () => {
    // Two cameras in a flat view: each its own 3D context, painted in order (floor first).
    expect(body(".rp-view")).not.toContain("preserve-3d");
    const layers = [...figure.matchAll(/class="rp-camera" data-rp="camera" data-rp-layer="(\w+)"/g)].map((m) => m[1]);
    expect(layers).toEqual(["floor", "model"]);
    const [floor, model] = figure.split('data-rp-layer="model"') as [string, string];
    // The floor: the ground, the cohort's slabs, the venture's base and the outlined tiers; nothing standing.
    for (const part of ['class="rp-ground"', 'data-rp-cell="1"', 'data-rp="base"', 'data-rp-ghost="1"', 'data-rp-ghost="2"']) {
      expect(floor, part).toContain(part);
      expect(model, part).not.toContain(part);
    }
    for (const part of ["data-rp-stretch=", "data-rp-slab=", 'data-rp="flag"', 'data-rp="target"', "data-rp-ramp=", 'data-rp="thread"', "data-rp-tag="]) {
      expect(model, part).toContain(part);
      expect(floor, part).not.toContain(part);
    }
    // Both layers move as one: the timeline takes every camera, spin and venture group.
    expect(motion).toContain(`const camera = all('[data-rp="camera"]');`);
    expect(motion).toContain(`const spin = all('[data-rp="spin"]');`);
    expect(motion).toContain(`const solid = all('[data-rp="solid"]');`);
    expect(motion).toContain("camera.length !== 2 || spin.length !== 2 || solid.length !== 2");
    // No two faces share a plane: invitations float above their cells, outlines appear only once the
    // venture has lifted clear of them, and side faces overlap by a pixel so no seam shows.
    expect(TAG.lift).toBeGreaterThanOrEqual(3);
    expect(TIMES.ghosts.at).toBeGreaterThan(TIMES.rise.at);
    expect(body(".rp-side")).toContain("width: calc(var(--r) * var(--u) + 1px);");
  });

  it("chooses pin on wide screens with a fine pointer (the climb's query), the plain list with a small final frame elsewhere", () => {
    expect(ROADMAP_WIDE_QUERY).toBe(CLIMB_WIDE_QUERY);
    expect(roadmapLayout("pin", true)).toBe("pin");
    expect(roadmapLayout("static", true)).toBe("columns");
    expect(roadmapLayout("static", false)).toBe("list");
    expect(roadmapLayout("rise", true)).toBe("list");
    expect(roadmapLayout("rise", false)).toBe("list");
    expect(html).toContain('data-roadmap-layout="list"');
    expect(motion).toContain("const mode = climbMode({ motion, fine, wide, failed });");
    expect(motion).toMatch(/\.catch\(\(\) => \{\s*if \(!cancelled\) setFailed\(true\);/);
    expect(body(".roadmap-object")).toMatch(/position: relative;\s*width: min\(100%, 360px\);\s*margin: 0 auto 24px;/);
    // Without motion on wide screens, all six blocks in two columns: 1, 3, 5 left; 2, 4 and the closing right.
    expect(body('[data-roadmap-layout="columns"] .roadmap-body')).toMatch(/grid-template-columns: minmax\(0, 1fr\) min\(44%, 560px\) minmax\(0, 1fr\);\s*grid-template-rows: repeat\(3, auto\);/);
    expect(body('[data-roadmap-layout="columns"] :is([data-roadmap-block="1"], [data-roadmap-block="3"], [data-roadmap-block="5"])')).toContain("grid-column: 1;");
    expect(body('[data-roadmap-layout="columns"] :is([data-roadmap-block="2"], [data-roadmap-block="4"], [data-roadmap-block="6"])')).toContain("grid-column: 3;");
    // The pin, as the climb's, but held below the floating header (not "center center").
    expect(motion).toMatch(/pin: el,\s*pinSpacing: false,\s*start: `top \$\{ROADMAP_TOP\}px`,\s*end: \(\) => `\+=\$\{space\.offsetHeight\}`,\s*scrub: true,\s*invalidateOnRefresh: true,/);
    expect(motion).toMatch(/undo = \(\) => \{\s*timeline\.scrollTrigger\?\.kill\(true\);\s*timeline\.kill\(\);\s*gsap\.set\(touched, \{ clearProps: "all" \}\);\s*ScrollTrigger\.refresh\(\);/);
    expect(motion).not.toMatch(/const touched = [^;]*target/);
  });

  it("animates only transform and opacity, opacity only on faces and text, with no onUpdate, loop or timer", () => {
    const allowed = new Set(["x", "y", "z", "rotation", "scale", "scaleY", "opacity", "duration", "ease", "clearProps", "scrollTrigger", "trigger", "start", "once"]);
    const calls = [...motion.matchAll(/\.(?:to|set|from)\(\s*([^,{]+|\[[^\]]*\]),\s*\{([^}]*)\}/g)];
    const keys = calls.flatMap((m) => [...m[2]!.matchAll(/(?:^|,)\s*("?[\w-]+"?)\s*:/g)].map((k) => k[1]!));
    expect(keys.length).toBeGreaterThan(60);
    for (const k of keys) expect(allowed, k).toContain(k);
    expect(motion).toContain("rotationX: POSES[i]!.tilt");
    expect(motion).not.toMatch(/\battr\s*:|setAttribute|points:|\bd:|strokeDash|\bwidth:|\bheight:|morph/i);
    // Opacity never on an element with 3D children (it would flatten them).
    const solids = /^\[?(camera|spin|solid|base|midline|slip|flag|cells|slabs|ramps|stretches|cell|slab|ramp|stretch|slabs\[\w+\]!|stretches\[\w+\]!)\]?$/;
    for (const m of calls.filter((c) => /opacity/.test(c[2]!))) expect(m[1]!.trim(), m[0]).not.toMatch(solids);
    for (const r of rules.filter((r) => /opacity/.test(r.body))) expect(r.selector).toMatch(/^(\.rp-hidden|\[data-roadmap-mode="pin"\] \.roadmap-block:not\(\[data-roadmap-block="1"\]\) > \.roadmap-text)$/);
    for (const src of [component, geometry, motion]) expect(src).not.toMatch(/repeat|yoyo|setTimeout|setInterval|requestAnimationFrame|onUpdate|snap|registerPlugin/);
    for (const src of [component, motion]) expect(src).not.toMatch(/mouse\w*|["']pointer\w*["']|["']touch\w*["']|\b(client|page|screen|offset|movement)[XY]\b/);
  });

  it("rises each block once in under 400 ms on small screens and touch", () => {
    expect(ROADMAP_RISE.durationS).toBeLessThan(0.4);
    expect(motion).toMatch(/scrollTrigger: \{ trigger: text, start: "top 92%", once: true \}/);
  });

  it("uses lime only as a fill behind ink or a drawn line, tokens only, and keeps the shading switchable", () => {
    expect(ROADMAP_SHADED).toBe(true);
    expect(flat).not.toContain("data-roadmap-shaded");
    expect(ROADMAP_TOKENS.chip).toBe("accent");
    expect(roadmapCss).not.toMatch(/(^|[^-])color: var\(--color-accent\)/);
    const lime = rules.filter((r) => /--color-accent/.test(r.body)).map((r) => r.selector);
    expect(lime.sort()).toEqual([".rp-flag path", ".rp-lime", ".rp-slab-lime", ".rp-slip", ".rp-tag polygon", ".rp-thread", "[data-roadmap-shaded] .rp-lime", ".roadmap-chip"].sort());
    expect(body(".roadmap-chip")).toMatch(/background: var\(--color-accent\);\s*color: var\(--color-ink\);/);
    expect(body(".rp-lime")).toContain("--rp-edge: var(--color-ink);");
    for (const sel of [".rp-flag path", ".rp-tag polygon"]) expect(body(sel)).toMatch(/fill: var\(--color-accent\);\s*stroke: var\(--color-ink\);/);
    expect(body(".rp-slab")).toContain("border: 1px solid var(--color-ink);");
    const shaded = rules.filter((r) => /gradient|shadow/i.test(r.body));
    expect(shaded.map((r) => r.selector)).toEqual(["[data-roadmap-shaded] .rp-ground"]);
    expect(roadmapCss).not.toMatch(/filter|blur|drop-shadow|backdrop|#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(|oklch/i);
  });
});
