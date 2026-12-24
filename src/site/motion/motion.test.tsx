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
import { JOURNEY_SHADED, Journey, stepNumber } from "@/site/components/journey";
import {
  BALL_RADIUS as JOURNEY_BALL_RADIUS,
  CAPTION,
  CARD,
  FINAL_VIEW,
  GATE,
  HOP,
  HOP_HEIGHT as JOURNEY_HOP_HEIGHT,
  JOURNEY_TIMING,
  LIFT,
  OFFSET,
  PERSPECTIVE,
  PITCH,
  ROAD,
  ROAD_SEGMENTS,
  ROAD_WIDTH,
  SCENE as JOURNEY_SCENE,
  STOP_YAW,
  ballAt,
  billboard,
  cameraMoves,
  captionFoot,
  gateFoot,
  inside,
  journeySchedule,
  overlaps,
  project,
  sineInOut,
  stopFoot,
  stopRoad,
  viewAt,
  viewAtStop,
  type JourneyBeat,
  type Rect,
} from "@/site/components/journey-geometry";
import {
  GATE_RISE,
  JOURNEY_RISE,
  JOURNEY_WIDE_QUERY,
  PIN_SCREENS as JOURNEY_PIN_SCREENS,
  SHADOW_AT_APEX as JOURNEY_SHADOW_AT_APEX,
  SQUASH as JOURNEY_SQUASH,
  TURN_EASE as JOURNEY_TURN_EASE,
  journeyLayout,
} from "./journey-motion";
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
    // The third ("One assessment, repeated three times...") became the journey's gate caption, not a heading.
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
    for (const name of ["thread-line.tsx", "line-reveal.tsx", "climb-motion.tsx", "journey-motion.tsx"]) {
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

describe("The journey (home page)", () => {
  const journeyProps = { heading: STEPS_HEADING, steps: STEPS, caption: DOES_HEADING, gates: DOES };
  const html = renderToStaticMarkup(createElement(Journey, journeyProps));
  const flat = renderToStaticMarkup(createElement(Journey, { ...journeyProps, shaded: false }));
  const page = renderToStaticMarkup(createElement(MemoryRouter, null, createElement(Home)));
  const component = read(join(SRC, "site", "components", "journey.tsx"));
  const geometry = read(join(SRC, "site", "components", "journey-geometry.ts"));
  const motion = read(join(MOTION_DIR, "journey-motion.tsx"));
  const css = read(join(SRC, "index.css"));
  const journeyCss = css.slice(css.indexOf("/* The journey (src/site/components/journey.tsx)"), css.indexOf("@media (prefers-reduced-motion: reduce)"));
  const rules = [...journeyCss.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ selector: m[1]!.replace(/\/\*[\s\S]*?\*\//g, "").trim(), body: m[2]! }));
  const unit = (n: number) => `calc(${n} * var(--u))`;

  /** The words exactly as the two blocks had them before (home.tsx at the last commit). */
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
  const pageText = textOf(page);
  const count = (hay: string, needle: string) => hay.split(needle).length - 1;

  it("keeps the two blocks' words exactly as before, each once on the page, and adds none", () => {
    expect(STEPS_HEADING).toBe(OLD.steps);
    expect(DOES_HEADING).toBe(OLD.does);
    expect(STEPS.map((s) => [s.title, s.body])).toEqual(OLD.stepItems);
    expect(DOES.map((d) => [d.title, d.body])).toEqual(OLD.doesItems);
    for (const text of [OLD.steps, OLD.does, ...OLD.stepItems.flat(), ...OLD.doesItems.flat(), "See how it works"]) expect(count(pageText, text), text).toBe(1);
    // The section says the heading, the button, the five numbered steps, the caption and the three gates, and nothing else.
    const section = page.slice(page.indexOf('<section aria-labelledby="journey-heading"'), page.indexOf("</section>", page.indexOf('<section aria-labelledby="journey-heading"')));
    const steps = OLD.stepItems.map(([t, b], i) => `${stepNumber(i)}${t}${b}`).join("");
    expect(textOf(section)).toBe(`${OLD.steps}See how it works${steps}${OLD.does}${OLD.doesItems.flat().join("")}`);
    expect(stepNumber(0)).toBe("01");
    // The journey's own files hold no words: no sentence, no stage wording, nothing quoted from the page.
    for (const src of [component, geometry, motion, journeyCss]) {
      for (const text of [OLD.steps, OLD.does, ...OLD.stepItems.flat(), ...OLD.doesItems.flat()]) expect(src.includes(text), text).toBe(false);
      expect(src).not.toMatch(/\b(Explore|Validate|Scale|Benchmark|Midline|Endline)\b|\blevels?\b/);
    }
  });

  it("is two real ordered lists, in reading order, with the drawing hidden and nothing said twice", () => {
    expect(html).toMatch(/^<section aria-labelledby="journey-heading"[^>]*><div[^>]*><div[^>]*><h2 id="journey-heading"/);
    expect(html.match(/<ol class="journey-stops">/g)).toHaveLength(1);
    expect(html.match(/<li class="journey-stop" data-journey-stop="\d">/g)).toHaveLength(5);
    expect(html.match(/<li class="journey-gate" data-journey-gate="\d">/g)).toHaveLength(3);
    expect(html).toMatch(/<div role="group" aria-labelledby="journey-gates-label" class="journey-gates"><div class="journey-caption-anchor"><div class="journey-card" data-journey-caption=""><p id="journey-gates-label" class="journey-caption">/);
    // Steps before the caption, the caption before the gates.
    expect(html.indexOf(OLD.stepItems[4]![1]!)).toBeLessThan(html.indexOf(OLD.does));
    expect(html.indexOf(OLD.does)).toBeLessThan(html.indexOf(OLD.doesItems[0]![0]!));
    // Gate titles stay headings, as before; step titles stay paragraphs.
    for (const [t] of OLD.doesItems) expect(html).toContain(`<h3 class="journey-title">${t}</h3>`);
    for (const [t] of OLD.stepItems) expect(html).toContain(`<p class="journey-title">${t}</p>`);
    // Every aria-hidden element is empty of text: the words are never in a hidden copy.
    for (const m of html.matchAll(/<(div|span) aria-hidden="true"[^>]*>/g)) {
      const start = m.index! + m[0].length;
      const rest = html.slice(start);
      let depth = 1;
      let end = 0;
      for (const tag of rest.matchAll(/<(\/?)(div|span)\b[^>]*>/g)) {
        depth += tag[1] ? -1 : 1;
        if (depth === 0) {
          end = tag.index!;
          break;
        }
      }
      expect(textOf(rest.slice(0, end)), m[0]).toBe("");
    }
    const home = read(join(SRC, "site", "pages", "home.tsx"));
    expect(home.indexOf("<Journey")).toBeGreaterThan(home.indexOf("{/* Problem */}"));
    expect(home.indexOf("<Journey")).toBeLessThan(home.indexOf("{/* Framework */}"));
    expect(home).not.toMatch(/What PAVE does|How it works \*\/|SectionTitle title="From invitation/);
  });

  it("renders the final view when motion is off: no ball, no reserve, no inline styles, nothing hidden", () => {
    expect(html).toContain('data-journey-mode="static"');
    expect(html).toContain('data-journey-shaded=""');
    expect(html).not.toMatch(/data-journey-ball|data-journey-contact|data-journey-reserve|style=|hidden(?!=)|visibility/);
    expect(html).toMatch(/<div class="journey-scene mt-12"><div class="journey-view"><div class="journey-tilt" data-journey-tilt=""><div class="journey-yaw" data-journey-yaw=""><div class="journey-dolly" data-journey-dolly="">/);
    // The final view is the CSS itself: yaw 0, looking down at the pitch, the world moved to the final target.
    expect(journeyCss).toMatch(/\[data-journey-layout="scene"\] \.journey-tilt \{[^}]*transform: rotateX\(-52deg\);/);
    expect(journeyCss).toMatch(/\[data-journey-layout="scene"\] \.journey-yaw \{\s*transform: rotateY\(0deg\);/);
    expect(journeyCss).toContain(`transform: translate3d(0, 0, ${unit(-FINAL_VIEW.tz)});`);
    expect(journeyCss).toMatch(/\[data-journey-layout="scene"\] \.journey-card \{[^}]*transform: rotateY\(0deg\) rotateX\(52deg\);/);
    expect(FINAL_VIEW).toEqual({ yaw: 0, tx: 0, tz: -150 });
    expect(PITCH).toBe(52);
    // Nothing in the CSS starts hidden: chips are lime and every card shows, as at the end of the pin.
    for (const r of rules.filter((r) => /\.journey-(card|plate|stop|gate|chip|chip-lime|caption|title|body)(?![\w-])/.test(r.selector))) expect(r.body, r.selector).not.toMatch(/opacity|visibility|display: none/);
    expect(journeyCss).toMatch(/\.journey-chip-lime \{[^}]*background: var\(--color-accent\);/);
  });

  it("geometry: the CSS places the road, cards, gates and caption where journey-geometry.ts says", () => {
    expect(JOURNEY_SCENE).toEqual({ width: 1200, height: 640 });
    expect(journeyCss).toContain("aspect-ratio: 1200 / 640;");
    expect(journeyCss).toContain("--u: calc(100cqw / 1200);");
    expect(journeyCss).toContain(`perspective: ${(PERSPECTIVE / JOURNEY_SCENE.width) * 100}cqw;`);
    for (let s = 1; s <= 5; s++) {
      const f = stopFoot(s);
      expect(journeyCss, `stop ${s}`).toMatch(new RegExp(`\\[data-journey-stop="${s}"\\] \\{\\s*--x: ${f.x};\\s*--z: ${f.z};`));
    }
    for (let g = 1; g <= 3; g++) {
      const f = gateFoot(g);
      expect(journeyCss, `gate ${g}`).toMatch(new RegExp(`\\[data-journey-gate="${g}"\\] \\{\\s*--x: ${f.x};\\s*--z: ${f.z};`));
    }
    expect(journeyCss).toMatch(new RegExp(`\\.journey-caption-anchor \\{\\s*--x: ${captionFoot().x};\\s*--z: ${captionFoot().z};`));
    ROAD_SEGMENTS.forEach((seg, i) => expect(journeyCss, `road ${i + 1}`).toMatch(new RegExp(`\\[data-journey-road="${i + 1}"\\] \\{\\s*--rx: ${seg.x};\\s*--rz: ${seg.z};\\s*--rl: ${seg.length};\\s*--rt: ${seg.turn};`)));
    expect(ROAD_SEGMENTS.map((s) => s.turn)).toEqual([0, 18.74, 0]);
    // Cards and gates stand OFFSET behind the road; the road is ROAD_WIDTH wide.
    expect(stopRoad(1).z - stopFoot(1).z).toBe(OFFSET);
    expect(journeyCss).toContain(`height: ${unit(ROAD_WIDTH)};`);
    expect(journeyCss).toContain(`width: ${unit(CARD.width)};`);
    expect(journeyCss).toContain(`left: ${unit(-CARD.width / 2)};`);
    expect(journeyCss).toContain(`padding: ${unit(CARD.padding)};`);
    expect(journeyCss).toContain(`font-size: ${unit(CARD.title)};`);
    expect(journeyCss).toContain(`font-size: ${unit(CARD.body)};`);
    expect(journeyCss).toContain(`bottom: ${unit(GATE.posts)};`);
    expect(journeyCss).toContain(`font-size: ${unit(CAPTION.font)};`);
    expect(journeyCss).toMatch(/\.journey-ball \{[^}]*width: calc\(16 \* var\(--u\)\);[^}]*transform-origin: 50% 100%;/);
    expect(JOURNEY_BALL_RADIUS * 2).toBe(16);
    // The projection agrees with the CSS chain: the target of the final view lands in the middle of the scene.
    expect(project({ x: 0, y: 0, z: FINAL_VIEW.tz }, FINAL_VIEW)).toEqual({ x: 0, y: 0, scale: 1 });
  });

  /** Estimated text heights (units): greedy wrapping with wide average glyphs, so real text is no taller. */
  const wrap = (text: string, font: number, width: number, em: number) => {
    let n = 1;
    let line = 0;
    for (const w of text.split(" ")) {
      const ww = w.length * font * em;
      if (line === 0) line = ww;
      else if (line + font * 0.28 + ww <= width) line += font * 0.28 + ww;
      else {
        n++;
        line = ww;
      }
    }
    return n;
  };
  const inner = CARD.width - 2 * CARD.padding;
  const textHeight = (title: string, body: string) => wrap(title, CARD.title, inner, 0.53) * CARD.title * CARD.titleLeading + 6 + wrap(body, CARD.body, inner, 0.55) * CARD.body * CARD.bodyLeading;
  const cardHeight = (i: number) => 2 * CARD.padding + CARD.chip + CARD.gap + textHeight(OLD.stepItems[i]![0]!, OLD.stepItems[i]![1]!);
  /** Gate 2's body is the longer scoring line once stage detail is shown: plan for the longer of the two. */
  const gateBodies = [OLD.doesItems[0]![1]!, HOME_SCORING_LINE.length > PROOF_ONLY_LINE.length ? HOME_SCORING_LINE : PROOF_ONLY_LINE, OLD.doesItems[2]![1]!];
  const gateHeight = (i: number) => GATE.posts + 2 * CARD.padding + textHeight(OLD.doesItems[i]![0]!, gateBodies[i]!);
  const captionWidth = OLD.does.length * CAPTION.font * 0.55 + 20;

  it("never covers or clips text: at every moment of the pin, everything shown is inside the scene and apart", () => {
    const { beats, total } = journeySchedule();
    const hopAt = (stop: number) => beats.find((b) => b.kind === "hop" && b.stop === stop)!.at;
    const gateAt = (gate: number) => beats.find((b) => b.kind === "gate" && b.gate === gate)!.at;
    let samples = 0;
    for (let t = 0; t <= total + 1e-9; t += total / 800) {
      const view = viewAt(t);
      const shown: { id: string; box: Rect; text: Rect }[] = [];
      const add = (id: string, box: Rect & { scale: number }, below: number) =>
        shown.push({ id, box, text: { left: box.left + CARD.padding * box.scale, right: box.right - CARD.padding * box.scale, top: box.top + CARD.padding * box.scale, bottom: box.bottom - (CARD.padding + below) * box.scale } });
      for (let s = 1; s <= 5; s++) {
        // A card shows from the start of its reveal (half a unit early, to be safe), lifted at most.
        if (s > 1 && t < hopAt(s) - JOURNEY_TIMING.reveal - 0.5) continue;
        add(`card ${s}`, billboard(stopFoot(s), CARD.width, cardHeight(s - 1), view, LIFT), 0);
      }
      for (let g = 1; g <= 3; g++) {
        if (t < gateAt(g)) continue;
        // A gate rises from GATE_RISE below its place.
        add(`gate ${g}`, billboard(gateFoot(g), GATE.width, gateHeight(g - 1) + GATE_RISE, view, -GATE_RISE), GATE.posts);
      }
      if (t >= gateAt(1)) {
        const box = billboard(captionFoot(), captionWidth, CAPTION.height, view, 0, true);
        shown.push({ id: "caption", box, text: box });
      }
      for (const { id, box } of shown) expect(inside(box), `${id} at ${t.toFixed(2)}: ${JSON.stringify(box)}`).toBe(true);
      for (let i = 0; i < shown.length; i++) for (let j = i + 1; j < shown.length; j++) expect(overlaps(shown[i]!.box, shown[j]!.box), `${shown[i]!.id} / ${shown[j]!.id} at ${t.toFixed(2)}`).toBe(false);
      // The ball, at the top of a hop included, never crosses any text.
      const hop = beats.find((b) => b.kind === "hop" && t >= b.at && t <= b.at + HOP);
      const ball = billboard(ballAt(t), 2 * JOURNEY_BALL_RADIUS, 2 * JOURNEY_BALL_RADIUS, view, hop ? JOURNEY_HOP_HEIGHT : 0);
      for (const { id, text } of shown) expect(overlaps(ball, text), `ball over ${id} at ${t.toFixed(2)}`).toBe(false);
      samples++;
    }
    expect(samples).toBeGreaterThan(700);
    // The final (static) view frames all eight and the caption, apart, in two rows.
    const final = [1, 2, 3, 4, 5].map((s) => billboard(stopFoot(s), CARD.width, cardHeight(s - 1), FINAL_VIEW)).concat([1, 2, 3].map((g) => billboard(gateFoot(g), GATE.width, gateHeight(g - 1), FINAL_VIEW)));
    for (const box of final) expect(inside(box)).toBe(true);
    for (let i = 0; i < final.length; i++) for (let j = i + 1; j < final.length; j++) expect(overlaps(final[i]!, final[j]!)).toBe(false);
  });

  it("keeps text at 13px or more on screen, and the pinned stage within 100vh, at 1024x700 to 1900x910", () => {
    let smallest = 1;
    for (let t = 0; t <= journeySchedule().total; t += 0.05) {
      const view = viewAt(t);
      for (let s = 1; s <= 5; s++) smallest = Math.min(smallest, project(stopFoot(s), view).scale);
      for (let g = 1; g <= 3; g++) smallest = Math.min(smallest, project(gateFoot(g), view).scale);
    }
    for (const [vw, vh] of [[1024, 700], [1024, 768], [1280, 700], [1280, 800], [1440, 900], [1900, 910]] as const) {
      const shell = Math.min(vw, 1200) - 72;
      const width = Math.min(shell, (vh - 170) * (JOURNEY_SCENE.width / JOURNEY_SCENE.height));
      const u = width / JOURNEY_SCENE.width;
      for (const size of [CARD.body, CARD.title, CAPTION.font, 17]) expect(size * u * smallest, `${vw}x${vh}: ${size} units`).toBeGreaterThanOrEqual(13);
      // The heading, capped, fits on one line beside the button (average glyph 0.5em, the button 170px).
      const heading = Math.min(Math.min(Math.max(30, 0.04 * vw), 54), 0.035 * vw, 44);
      expect(OLD.steps.length * heading * 0.5 + 24 + 170, `${vw}x${vh} heading`).toBeLessThanOrEqual(shell);
      // py-6 above and below, the heading row (the button is 46px high), mt-4, the scene.
      const stage = 24 + Math.max(heading * 1.06, 46) + 16 + width * (JOURNEY_SCENE.height / JOURNEY_SCENE.width) + 24;
      expect(stage, `${vw}x${vh} stage`).toBeLessThanOrEqual(vh);
    }
    expect(journeyCss).toMatch(/\[data-journey-mode="pin"\] \.journey-scene \{\s*max-width: calc\(\(100vh - 170px\) \* 1200 \/ 640\);/);
    expect(journeyCss).toMatch(/\[data-journey-mode="pin"\] \.journey-heading \{\s*font-size: min\(var\(--text-display-2\), 3\.5vw, 44px\);/);
    expect(component).toContain('mode === "pin" ? "py-6" : "py-16 md:py-24 xl:py-32"');
    expect(component).toContain('mode === "pin" ? "mt-4" : "mt-12"');
    // Nothing of the drawing may widen the page.
    expect(html).toMatch(/^<section [^>]*class="journey overflow-x-clip border-t border-line"/);
  });

  it("is a plain list on small screens and touch: the drawing hidden, no 3D outside the scene", () => {
    expect(journeyLayout("rise", true)).toBe("list");
    expect(journeyLayout("rise", false)).toBe("list");
    expect(journeyLayout("static", false)).toBe("list");
    expect(journeyLayout("static", true)).toBe("scene");
    expect(journeyLayout("pin", true)).toBe("scene");
    expect(html).toContain('data-journey-layout="list"');
    expect(journeyCss).toMatch(/:is\(\.journey-ground, \.journey-shadow, \.journey-posts, \.journey-plate-bg\) \{\s*display: none;/);
    // Every rule that places or turns things in 3D applies to the scene only (the shadow is hidden in the list).
    for (const r of rules.filter((r) => /transform|perspective|preserve-3d|aspect-ratio|cqw/.test(r.body))) {
      expect(r.selector, r.selector).toMatch(/^\[data-journey-layout="scene"\]|^\[data-journey-mode="pin"\]|^\.journey-(shadow|ball|contact)$/);
    }
  });

  it("chooses pin on wide screens with a fine pointer (the climb's query), a one-time rise elsewhere, static without motion", () => {
    expect(JOURNEY_WIDE_QUERY).toBe(CLIMB_WIDE_QUERY);
    expect(motion).toContain("const mode = climbMode({ motion, fine, wide, failed });");
    expect(motion).toMatch(/\.catch\(\(\) => \{\s*if \(!cancelled\) setFailed\(true\);/);
    expect(JOURNEY_PIN_SCREENS).toBe(4);
    expect(motion).toMatch(/pin: el,\s*pinSpacing: false,\s*start: "center center",\s*end: \(\) => `\+=\$\{space\.offsetHeight\}`,\s*scrub: true,\s*invalidateOnRefresh: true,/);
    expect(component).toMatch(/\{mode === "pin" && <div ref=\{reserve\} \{\.\.\.\{ \[JOURNEY_RESERVE_ATTR\]: "" \}\} aria-hidden="true" className="h-\[400vh\]" \/>\}\s*<\/section>/);
    expect(motion).toMatch(/ScrollTrigger\.refresh\(\);\s*const touched = [^\n]*\n\s*undo = \(\) => \{\s*timeline\.scrollTrigger\?\.kill\(true\);\s*timeline\.kill\(\);\s*gsap\.set\(touched, \{ clearProps: "all" \}\);\s*ScrollTrigger\.refresh\(\);/);
    expect(motion).toContain("const px = (units: number) => () => (units * scene.clientWidth) / SCENE.width;");
  });

  it("tells the story in order: roll and hop to each waypoint, the gates on the last stretch, then the final view", () => {
    const { beats, total } = journeySchedule();
    expect(beats.map((b) => (b.kind === "roll" || b.kind === "hop" ? `${b.kind} ${b.stop}` : b.kind === "gate" ? `gate ${b.gate}` : b.kind))).toEqual([
      "roll 2", "hop 2", "roll 3", "hop 3", "roll 4", "hop 4", "roll 5", "gate 1", "gate 2", "gate 3", "hop 5", "final",
    ]);
    for (let i = 1; i < beats.length; i++) expect(beats[i]!.at).toBeGreaterThanOrEqual(beats[i - 1]!.at);
    // The gates rise while the ball is on the near stretch, after the camera has settled there.
    const leg = beats.find((b) => b.kind === "roll" && b.stop === 5) as Extract<JourneyBeat, { kind: "roll" }>;
    const nearStart = leg.at + leg.times[2]!;
    for (const b of beats.filter((b) => b.kind === "gate")) {
      expect(b.at).toBeGreaterThanOrEqual(nearStart);
      expect(b.at).toBeLessThan(leg.at + leg.duration);
      expect(ballAt(b.at).z).toBe(ROAD.near);
    }
    const settle = cameraMoves().find((m) => m.at === leg.at)!;
    expect(settle.at + settle.duration).toBeCloseTo(nearStart, 6);
    // The ball is on the road under each waypoint when it hops, and ends at waypoint 5.
    for (const b of beats.filter((b) => b.kind === "hop")) expect(ballAt(b.at)).toEqual(stopRoad((b as { stop: number }).stop));
    expect(ballAt(total)).toEqual(stopRoad(5));
    // On a 900px-high screen: a hop well under 400px of scroll, and no turn faster than 12 degrees per 100px.
    const pxPerUnit = (JOURNEY_PIN_SCREENS * 900) / total;
    expect(HOP * pxPerUnit).toBeLessThan(400);
    let from = viewAtStop(1);
    for (const m of cameraMoves()) {
      const degrees = Math.abs(m.view.yaw - from.yaw);
      expect(degrees, "a sway of at most about 12 degrees per stretch").toBeLessThanOrEqual(12);
      expect((degrees / (m.duration * pxPerUnit)) * 100).toBeLessThanOrEqual(12);
      from = m.view;
    }
    expect(STOP_YAW.every((y) => Math.abs(y) <= 6)).toBe(true);
    expect(sineInOut(0)).toBe(0);
    expect(sineInOut(1)).toBe(1);
    expect(sineInOut(0.5)).toBeCloseTo(0.5, 10);
  });

  it("turns the cards, gates, caption and ball back by exactly the camera's yaw, in the same tweens", () => {
    expect(JOURNEY_TURN_EASE).toBe("sine.inOut");
    expect(motion).toContain("const billboards = [...cards, ...gateCards, caption, ball];");
    expect(motion).toMatch(
      /const turn = \{ duration, ease: TURN_EASE \};\s*timeline\.to\(yaw, \{ rotationY: view\.yaw, \.\.\.turn \}, at\);\s*timeline\.to\(dolly, \{ x: px\(-view\.tx\), z: px\(-view\.tz\), \.\.\.turn \}, at\);\s*timeline\.to\(billboards, \{ rotationY: -view\.yaw, \.\.\.turn \}, at\);/,
    );
    expect(motion).toContain("timeline.set(billboards, { rotationY: -first.yaw, rotationX: PITCH }, 0);");
    expect(motion).toContain("for (const m of cameraMoves()) move(m.view, m.at, m.duration);");
    // The yaw turns only in camera moves.
    expect(motion.match(/rotationY:/g)).toHaveLength(4);
  });

  it("lifts a reached card and turns its chip lime; dims the one left behind on its plate and chip, its title still 4.5:1", () => {
    expect(DIMMED).toBe(0.45);
    expect(motion).toContain('import { CLIMB_WIDE_QUERY, DIMMED, climbMode, type ClimbMode } from "./climb-motion";');
    expect(motion).toContain("timeline.to(plates[i]!, { y: px(-LIFT), duration: JOURNEY_TIMING.dim, ease: \"power2.out\" }, land - 0.1);");
    expect(motion).toContain("timeline.to(limes[i]!, { opacity: 1, duration: JOURNEY_TIMING.dim }, land - 0.1);");
    expect(motion).toContain('timeline.to(plates[i - 1]!, { y: 0, "--journey-ink": 0, duration: JOURNEY_TIMING.dim }, land - 0.1);');
    expect(motion).toContain("timeline.to([plateBgs[i - 1]!, limes[i - 1]!], { opacity: DIMMED, duration: JOURNEY_TIMING.dim }, land - 0.1);");
    // Opacity never on an element with 3D children: not the lists, items, world or camera.
    expect(motion).not.toMatch(/\.(?:to|set|from)\((?:stops|gateItems|dolly|yaw|tilt),\s*\{[^}]*opacity/);
    expect(css).toMatch(/\.journey-title \{\s*color: color-mix\(in srgb, var\(--color-ink\) calc\(var\(--journey-ink, 1\) \* 100%\), var\(--color-muted\)\);/);
  });

  it("animates only transform and opacity (and the titles' one variable), with no onUpdate, loop or timer", () => {
    const allowed = new Set(["x", "y", "z", "rotationX", "rotationY", "scale", "scaleX", "scaleY", "opacity", "duration", "ease", "clearProps", '"--journey-ink"', "scrollTrigger", "trigger", "start", "once"]);
    const keys = [...motion.matchAll(/\.(?:to|set|from)\(\s*[^,]+,\s*\{([^}]*)\}/g)].flatMap((m) => [...m[1]!.matchAll(/(?:^|,)\s*("?[\w-]+"?)\s*:/g)].map((k) => k[1]!));
    expect(keys.length).toBeGreaterThan(30);
    for (const k of keys) expect(allowed, k).toContain(k);
    for (const spread of [JOURNEY_SQUASH, JOURNEY_SHADOW_AT_APEX]) for (const k of Object.keys(spread)) expect(allowed).toContain(k);
    for (const src of [component, geometry, motion]) expect(src).not.toMatch(/repeat|yoyo|setTimeout|setInterval|requestAnimationFrame|onUpdate|snap/);
    for (const src of [component, motion]) expect(src).not.toMatch(/mouse\w*|["']pointer\w*["']|["']touch\w*["']|\b(client|page|screen|offset|movement)[XY]\b/);
  });

  it("rises each item once in under 400 ms on small screens and touch", () => {
    expect(JOURNEY_RISE.durationS).toBeLessThan(0.4);
    expect(motion).toMatch(/scrollTrigger: \{ trigger: item, start: "top 92%", once: true \}/);
  });

  it("uses the accent only on the road's centre line and the reached chips, and keeps every gradient and shadow in the shading block", () => {
    expect(JOURNEY_SHADED).toBe(true);
    expect(flat).not.toContain("data-journey-shaded");
    for (const r of rules.filter((r) => /--color-accent/.test(r.body))) expect(r.selector, r.selector).toMatch(/\.journey-road-line$|\.journey-chip-lime$/);
    expect(journeyCss).toMatch(/\.journey-road-line \{[^}]*border-top: calc\(3 \* var\(--u\)\) dashed var\(--color-accent\);/);
    const shaded = rules.filter((r) => /gradient|shadow/i.test(r.body));
    expect(shaded.length).toBeGreaterThanOrEqual(6);
    for (const r of shaded) for (const sel of r.selector.split(",")) expect(sel.trim(), sel).toMatch(/^\[data-journey-shaded\] /);
    for (const r of rules.filter((r) => !r.selector.startsWith("[data-journey-shaded]"))) expect(r.body, r.selector).not.toMatch(/gradient|shadow|color-mix\(in srgb, var\(--color-(?!ink\) calc)/);
    expect(journeyCss).not.toMatch(/filter|blur|drop-shadow|backdrop|#[0-9a-f]{3,8}\b|rgba?\(/i);
    // The ground under the cards stays between subtle and canvas (see the contrast test).
    expect(journeyCss).toContain("background: radial-gradient(ellipse 50% 50% at 50% 50%, var(--color-subtle), transparent 80%);");
  });
});
