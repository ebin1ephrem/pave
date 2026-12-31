import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LINE_REVEAL, LINE_REVEAL_ATTR, LineReveal, LineRevealMarkup, PENDING, isInViewport, lineIndexes, splitHighlight, splitWords } from "./line-reveal";
import { ACCENT_STEP, CLIMB_BANDS, CLIMB_FACES, CLIMB_HEADING, CLIMB_SENTENCE, CLIMB_SHADED, Climb, ClimbStaircase, FACES, bandRange } from "@/site/components/climb";
import { BALL_RADIUS, CLIMB_VIEWS, HEIGHT, ISO_ELEVATION, LABEL_DEPTH, LABEL_RISE, LABEL_STEPS, SCENE, UNITS, labelFoot, topCentre, turnAngle, viewBefore, viewForBand } from "@/site/components/climb-geometry";
import { BANDS } from "@/site/content";
import { CLIMB_SCATTER, CLIMB_START_OPACITY, CLIMB_TIMING, DIMMED, HOP_HEIGHT, PIN_SCREENS, SHADOW_AT_APEX, SQUASH, SQUASH_DROP, TURN_EASE, climbMode, climbSchedule, glideUnits } from "./climb-motion";
import { HERO_POINTER_QUERY, HeroField } from "@/site/components/hero-field";
import * as hero from "@/site/components/hero-field-geometry";
import { DRAWN_ATTR, startHeroFlow } from "./hero-flow";
import { PAGE_TRANSITION_SELECTOR, ScrollRefresh, afterPageTransition } from "./scroll-refresh";
import { FRONT_SIDES, ROADMAP_SHADED, ROADMAP_TOKENS, Roadmap, RoadmapObject, stepNumber } from "@/site/components/roadmap";
import { SampleProfileChart, SampleTag } from "@/site/components/visuals";
import { DIMENSION_QUESTIONS } from "@/site/content";
import { DIMENSIONS as FRAMEWORK_DIMENSIONS } from "../../../framework/schema";
import {
  ANSWERED,
  BESIDE,
  BILLS,
  BLOCKS,
  BLOCK_AT,
  BOX,
  CAMERA,
  CAP,
  CAP_Z,
  CELLS,
  CELL_ARRIVE,
  CELL_R,
  COLUMN,
  CENTRED,
  CHART,
  COLLAPSED,
  DIMENSIONS,
  DIMENSION_STEP,
  DOT,
  ENDLINE,
  EVIDENCE,
  FADE,
  FINAL,
  FLAT,
  HOLD_FADE,
  LABEL,
  MIDLINE,
  NAME_GAP,
  NOTCH,
  NUMERAL,
  OVERRIDDEN,
  PERSPECTIVE as ROADMAP_PERSPECTIVE,
  POSES,
  PROFILE,
  PROFILE_HOLD,
  R,
  RAMP,
  REVIEWED,
  REVIEW_KEY,
  RISE_HOLD,
  ROADMAP_LIME_CAPS_STAY,
  SIDES,
  SLAB,
  SEED,
  SLIP,
  STEP,
  STORY,
  TAG,
  TARGET,
  THREAD,
  TIER,
  TIER_LABEL,
  TIMES,
  TOTAL,
  VERDICTS,
  WEAKEST,
  arrivalOf,
  billRisen,
  billScale,
  billScaleAt,
  cameraAt,
  chartBox,
  columnAt,
  columnOf,
  dimensionOf,
  dotAnchor,
  dotOpacity,
  fadeInto,
  finalPoints,
  heightAt,
  heightTweens,
  hexCorners,
  hiddenEvidence,
  hull,
  noteAnchor,
  noteOpacity,
  polygonMeetsRect,
  polygonsMeet,
  project as projectModel,
  reachAt,
  revealAt,
  reviewQuads,
  riseAt,
  riseTweens,
  sineInOut,
  slabAt,
  slotOf,
  stepStart,
  textOpacity,
  tierAt,
  topTweens,
  towerAnchor,
  towerLabel,
  towerTop,
  vertexOpacity,
  type Bill,
  type Camera,
  type Point3,
  type Rect,
} from "@/site/components/roadmap-geometry";
import {
  PIN_SCREENS as ROADMAP_PIN_SCREENS,
  ROADMAP_TOP,
  TEXT_SHIFT,
  TURN_EASE as ROADMAP_TURN_EASE,
  roadmapLayout,
} from "./roadmap-motion";
import Home, { CHECKPOINTS, DOES, DOES_HEADING, PROFILE_DIMENSIONS, REPORT_BODY, REPORT_TITLE, STEPS, STEPS_HEADING } from "@/site/pages/home";
import { PROOF_ONLY_LINE } from "@/site/config";
import { HOME_SCORING_LINE } from "@/site/stage-detail-content";
import { COARSE_POINTER_QUERY, REDUCED_MOTION_QUERY, watchMotion } from "./use-motion";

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
  it("is off under reduced motion only: a touch screen plays it all", () => {
    const seen = (initial: Record<string, boolean>) => {
      const out: boolean[] = [];
      const { media, listeners } = fakeMedia(initial);
      watchMotion(media, (on) => out.push(on))();
      expect(listeners.has(COARSE_POINTER_QUERY)).toBe(false);
      return out;
    };
    expect(seen({})).toEqual([true]);
    expect(seen({ [COARSE_POINTER_QUERY]: true })).toEqual([true]);
    expect(seen({ [REDUCED_MOTION_QUERY]: true })).toEqual([false]);
    expect(REDUCED_MOTION_QUERY).toBe("(prefers-reduced-motion: reduce)");
    expect(COARSE_POINTER_QUERY).toBe("(pointer: coarse), (hover: none)");
    for (const p of motionSources) expect(p.text, p.name).not.toMatch(/disableOnCoarse|motionAllowed/);
  });

  it("follows the settings when they change, and stops listening on clean-up", () => {
    const { media, set, listeners } = fakeMedia({});
    const seen: boolean[] = [];
    const stop = watchMotion(media, (on) => seen.push(on));
    set(REDUCED_MOTION_QUERY, true);
    set(REDUCED_MOTION_QUERY, false);
    set(COARSE_POINTER_QUERY, true);
    expect(seen).toEqual([true, false, true]);
    stop();
    expect([...listeners.values()].every((s) => s.size === 0)).toBe(true);
  });

  it("starts off, so the server render and first paint are the static versions", () => {
    expect(read(join(MOTION_DIR, "use-motion.ts"))).toContain("const [enabled, setEnabled] = useState(false);");
  });
});

describe("ScrollRefresh", () => {
  const src = read(join(MOTION_DIR, "scroll-refresh.tsx"));

  it("draws nothing: the vertical thread line is gone from every public page", () => {
    expect(renderToStaticMarkup(createElement(ScrollRefresh))).toBe("");
    expect(existsSync(join(MOTION_DIR, "thread-line.tsx"))).toBe(false);
    const all = readdirSync(SRC, { recursive: true }).map((n) => join(SRC, String(n))).filter((p) => /\.(tsx?|css)$/.test(p) && !/\.test\./.test(p));
    for (const p of all) expect(read(p), rel(p)).not.toMatch(/thread-line|ThreadLine/);
    // The progress bar along the top stays.
    expect(read(join(SRC, "site", "components", "site-layout.tsx"))).toMatch(/<ScrollProgress\b/);
  });

  it("measures again whenever the body changes size, with no timers", () => {
    expect(src).toContain("new ResizeObserver(() => ScrollTrigger.refresh())");
    expect(src).toContain("resize?.observe(document.body);");
    expect(src).toContain("resize?.disconnect();");
    expect(src).toContain("const { enabled } = useMotion();");
    expect(src).not.toMatch(/setTimeout|setInterval|requestAnimationFrame|scrub:|\.(?:to|from|fromTo)\(/);
  });

  it("measures again once the page transition has finished", () => {
    expect(src).toContain("afterPageTransition(document.querySelector(PAGE_TRANSITION_SELECTOR), () => ScrollTrigger.refresh());");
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

  it("starts again from the top on a new page: the layout scrolls to 0 before the page is measured", () => {
    const layout = read(join(SRC, "site", "components", "site-layout.tsx"));
    // ScrollManager scrolls in a layout effect; this measures in a plain effect, which runs after it.
    expect(layout).toMatch(/useLayoutEffect\(\(\) => \{[\s\S]*?window\.scrollTo\(0, 0\);\s*(\/\/ eslint[^\n]*\n\s*)?\}, \[pathname, hash\]\);/);
    expect(src).toMatch(/\buseEffect\(\(\) => \{\s*if \(!enabled\) return;/);
    expect(src).not.toContain("useLayoutEffect");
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
    // The landing intro has its own timers, among them its failsafe (intro.test.ts).
    for (const { name, text } of motionSources.filter((s) => !s.name.startsWith("intro-"))) expect(text, name).not.toMatch(/setTimeout|setInterval/);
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
    // The hero's canvas (hero-flow.ts) draws glass: its colours are checked with it, below.
    for (const { name, text } of motionSources.filter((s) => !s.name.endsWith("hero-flow.ts"))) {
      expect(text, name).not.toMatch(/gradient|glow|blur|box-shadow|drop-shadow|\bfilter[:-]|#[0-9a-f]{3,8}\b|rgba?\(/i);
      for (const bg of text.match(/\bbg-[a-z-]+/g) ?? []) expect(bg, name).toBe("bg-accent");
    }
  });

  it("is used on the home hero and one section heading only; the scroll measuring is mounted there and nowhere else", () => {
    const home = read(join(SRC, "site", "pages", "home.tsx"));
    // The third ("One assessment, repeated three times...") is now the roadmap's closing caption, not a heading.
    expect(home.match(/<LineReveal\b/g)).toHaveLength(2);
    expect(home).toMatch(/<LineReveal\s+as="h1"/);
    const users = (dir: string): string[] =>
      readdirSync(dir).flatMap((n) => {
        const p = join(dir, n);
        if (statSync(p).isDirectory()) return users(p);
        return /\.tsx?$/.test(n) && !/\.test\./.test(n) && /<(LineReveal|ScrollRefresh|HeroField)\b/.test(read(p)) ? [rel(p)] : [];
      });
    // The pages with a scene of their own (page-scenes.css) also keep it measured, and use nothing else of these.
    const scenes = ["framework", "pricing", "product", "who"].map((n) => `src/site/pages/${n}.tsx`);
    expect(users(SRC).sort()).toEqual(["src/site/pages/home.tsx", ...scenes].sort());
    for (const p of scenes) {
      const page = read(join(SRC, "..", p));
      expect(page.match(/<ScrollRefresh \/>/g), p).toHaveLength(1);
      expect(page, p).not.toMatch(/<(LineReveal|HeroField)\b/);
    }
    expect(home.match(/<ScrollRefresh \/>/g)).toHaveLength(1);
    expect(home.match(/<HeroField \/>/g)).toHaveLength(1);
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

  it("covers the hero: its drawing is a chunk of its own, fetched when the browser is idle, and uses no GSAP", () => {
    const file = join(SRC, "site", "components", "hero-field.tsx");
    const reached = [...reachable(join(SRC, "site", "pages", "home.tsx"))].map((f) => (existsSync(f) ? rel(f) : f));
    expect(reached).toContain("src/site/components/hero-field.tsx");
    for (const lazy of ["src/site/motion/hero-flow.ts", "src/site/components/hero-field-geometry.ts"]) expect(reached).not.toContain(lazy);
    const src = read(file);
    expect([...src.matchAll(/import\("([^"]+)"\)/g)].map((m) => m[1])).toEqual(["@/site/motion/hero-flow"]);
    expect([...reachable(join(MOTION_DIR, "hero-flow.ts"))].map(rel).sort()).toEqual(["src/site/components/hero-field-geometry.ts", "src/site/motion/hero-flow.ts", "src/site/motion/stage.ts", "src/site/motion/use-motion.ts", "react"].sort());
    expect([...reachable(file)].map((f) => (existsSync(f) ? rel(f) : f)).filter((f) => /gsap/.test(f))).toEqual([]);
    expect(existsSync(join(MOTION_DIR, "hero-motion.tsx"))).toBe(false);
    expect(src).toMatch(/whenIdle\(\(\) => \{\s*import\(/);
    expect(src).toContain("window.requestIdleCallback(run, { timeout: IDLE_TIMEOUT_MS })");
    const others = roots.filter((r) => /hero-flow|hero-field/.test(read(r))).map(rel);
    expect(others).toEqual([]);
  });

  it("covers the problem section: its drawing is a chunk of its own, fetched when the section comes near, and uses no GSAP", () => {
    const loop = join(MOTION_DIR, "problem-dots-loop.ts");
    const reached = [...reachable(join(SRC, "site", "pages", "home.tsx"))].map((f) => (existsSync(f) ? rel(f) : f));
    expect(reached).toContain("src/site/components/problem-dots.tsx");
    expect(reached).toContain("src/site/motion/problem-motion.tsx");
    for (const lazy of ["src/site/motion/problem-dots-loop.ts", "src/site/components/problem-dots-geometry.ts", "src/site/components/dot-bridge-geometry.ts"]) expect(reached).not.toContain(lazy);
    expect([...reachable(loop)].map(rel).sort()).toEqual([
      "src/site/components/climb-geometry.ts",
      "src/site/components/dot-bridge-geometry.ts",
      "src/site/components/dot-passage.ts",
      "src/site/components/problem-dots-geometry.ts",
      "src/site/components/roadmap-geometry.ts",
      "src/site/motion/problem-dots-loop.ts",
      "src/site/motion/stage.ts",
      "src/site/motion/use-motion.ts",
      "react",
    ].sort());
    expect(roots.filter((r) => /problem-dots|problem-motion|dot-(passage|bridge)/.test(read(r))).map(rel)).toEqual([]);
    for (const r of roots) for (const f of reachable(r)) if (existsSync(f)) expect(rel(f), rel(r)).not.toMatch(/problem-(dots|motion)|dot-(passage|bridge)/);
  }, 30000);

  it("covers the landing intro: a small start in the entry, its drawing a chunk of its own, and no GSAP in either", () => {
    const reached = [...reachable(join(SRC, "main.tsx"))].map((f) => (existsSync(f) ? rel(f) : f));
    expect(reached).toContain("src/site/motion/intro-boot.ts");
    for (const lazy of ["intro-play", "intro-thread", "intro-letters"]) expect(reached).not.toContain(`src/site/motion/${lazy}.ts`);
    expect([...reachable(join(MOTION_DIR, "intro-play.ts"))].map(rel).sort()).toEqual(["src/site/motion/intro-letters.ts", "src/site/motion/intro-play.ts", "src/site/motion/intro-thread.ts"]);
    expect([...reachable(join(MOTION_DIR, "intro-boot.ts"))].filter((f) => /gsap/.test(f))).toEqual([]);
    expect(roots.filter((r) => /intro-(boot|play)/.test(read(r))).map(rel)).toEqual([]);
  });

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
  }, 30000);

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
    for (const name of ["scroll-refresh.tsx", "line-reveal.tsx", "climb-motion.tsx", "roadmap-motion.tsx", "problem-motion.tsx", "grid-motion.tsx", "sector-motion.tsx", "closing-motion.tsx", "screens-motion.tsx", "prism-motion.tsx", "shapes-motion.tsx", "plates-motion.tsx"]) {
      const src = read(join(MOTION_DIR, name));
      expect(src, name).toMatch(/useEffect\(\(\) => \{\s*if \(!enabled\) return;[\s\S]*?loadGsap\(\)/);
      expect(src.match(/loadGsap\(\)/g), name).toHaveLength(1);
    }
  });
});

describe("The hero's slabs (hero-field-geometry.ts)", () => {
  const { LIFT, PULL, SEED } = hero;
  const SIZES = [[1280, 736], [1900, 846], [1024, 636], [390, 780]] as const;
  const far = (a: hero.Point, b: hero.Point) => Math.hypot(a.x - b.x, a.y - b.y);

  it("makes 280 slabs and 12 stragglers, about 60 percent as many on small screens and touch, the same every time for the same seed", () => {
    expect([hero.slabCount(1280, false), hero.slabCount(768, false), hero.slabCount(767, false), hero.slabCount(1280, true)]).toEqual([280, 280, 168, 168]);
    expect([hero.strayCount(1280, false), hero.strayCount(768, false), hero.strayCount(767, false), hero.strayCount(1280, true)]).toEqual([12, 12, 7, 7]);
    for (const n of [12, 7]) {
      const strays = hero.makeStragglers(n);
      expect(strays).toHaveLength(n);
      expect(hero.makeStragglers(n)).toEqual(strays);
      expect(hero.makeStragglers(n, SEED + 1)).not.toEqual(strays);
      expect(strays.filter((s) => s.lime)).toHaveLength(Math.floor(n / 6));
      for (const s of strays) {
        expect(s.diameter).toBeGreaterThanOrEqual(7);
        expect(s.diameter).toBeLessThanOrEqual(18.2);
      }
    }
    for (const n of [280, 120]) {
      const slabs = hero.makeSlabs(n);
      expect(slabs).toHaveLength(n);
      expect(hero.makeSlabs(n)).toEqual(slabs);
      expect(hero.makeSlabs(n, SEED + 1)).not.toEqual(slabs);
      // One in six.
      expect(slabs.filter((s) => s.lime)).toHaveLength(Math.round(n / 6));
      for (const s of slabs) {
        expect(s.diameter).toBeGreaterThanOrEqual(10);
        expect(s.diameter).toBeLessThanOrEqual(26);
        for (const v of [s.x, s.y, s.depth]) expect(v >= 0 && v <= 1).toBe(true);
        expect((2 * Math.PI) / s.spin).toBeGreaterThan(7.5);
        expect((2 * Math.PI) / s.spin).toBeLessThanOrEqual(10);
      }
    }
    expect(hero.DEPTH.scale).toEqual([0.6, 1.3]);
    expect(hero.THICKNESS).toBe(0.14);
  });

  it("draws the small ones simply, decided at rest, and keeps every slab clear of the hero's bottom edge", () => {
    expect([hero.DETAIL_PX, hero.FLAT_PX]).toEqual([14, 10]);
    const slabs = hero.makeSlabs(280);
    const small = slabs.filter((s) => hero.sizeOnScreen(s, 1280) < 14);
    expect(small.length).toBeGreaterThan(40);
    expect(small.length).toBeLessThan(240);
    expect(hero.sizeOnScreen({ ...slabs[0]!, lift: 1 } as hero.Slab, 1280)).toBe(hero.sizeOnScreen(slabs[0]!, 1280));
    // The largest slab, near, on the widest window and fully lifted, with its shadow.
    const radius = (hero.sizeOnScreen({ diameter: 26, depth: 1 }, 4000) / 2) * LIFT.scale;
    expect(hero.centreOf({ x: 1, y: 1 }, 4000, 900).y + radius * (1 + 0.72)).toBeLessThanOrEqual(900);
    const src = read(join(MOTION_DIR, "hero-flow.ts"));
    expect(src).toContain("if (size < DETAIL_PX) {");
    expect(src).toContain("const flat = size < FLAT_PX;");
    expect(src).toContain("const size = sizeOnScreen(slab, width);");
    // The one cap drawn of a small slab is the same as in the full drawing.
    for (const s of slabs) {
      const cap = hero.slabFaces(s, 6).find((f) => f.kind !== "side" && f.facing);
      const only = hero.facingCap(s, 6);
      expect(only?.kind).toBe(cap?.kind);
      only?.points.forEach((p) => expect(Math.min(...cap!.points.map((q) => far(p, q)))).toBeLessThan(1e-6));
    }
  });

  it("forms a cone: the full height at the right edge, 65 percent at the left, a straight taper about the middle", () => {
    for (const [w, h] of SIZES) {
      expect(hero.coneHalf(w, w, h)).toBeCloseTo(h / 2, 6);
      expect(hero.coneHalf(w / 2, w, h)).toBeCloseTo((h / 2) * 0.825, 6);
      expect(hero.coneHalf(0, w, h)).toBeCloseTo((h / 2) * 0.65, 6);
      for (const s of [...hero.makeSlabs(280), ...[0, 1].flatMap((y) => [0, 0.3, 0.7, 1].map((x) => ({ x, y })))]) {
        const at = hero.centreOf(s, w, h);
        expect(Math.abs(at.y - h / 2)).toBeLessThanOrEqual(hero.coneHalf(at.x, w, h) + 1e-6);
      }
      // It is filled to its edge at the top.
      const at = hero.centreOf({ x: 0.5, y: 0 }, w, h);
      expect(h / 2 - at.y).toBeCloseTo(hero.coneHalf(at.x, w, h), 6);
    }
  });

  it("draws each slab in towards the middle line as it moves left, so neighbours get closer", () => {
    for (const y of [0, 0.2, 0.7, 1]) {
      let s = { ...hero.makeSlabs(1)[0]!, x: 0.95, y };
      let last = hero.centreOf(s, 1280, 736);
      const first = last;
      for (let i = 0; i < 400; i++) {
        s = hero.flow(s, 0.05);
        const at = hero.centreOf(s, 1280, 736);
        expect(at.x).toBeLessThan(last.x);
        expect(Math.abs(at.y - 368)).toBeLessThan(Math.abs(last.y - 368));
        expect(Math.sign(at.y - 368)).toBe(Math.sign(first.y - 368));
        last = at;
      }
    }
  });

  it("keeps the stragglers in the empty corners on the left, never in the cone, fading in, drifting and starting again elsewhere", () => {
    expect(hero.STRAY).toMatchObject({ scale: 0.7, fadeInS: 1.5 });
    for (const [w, h] of SIZES) {
      for (const first of hero.makeStragglers(12)) {
        let s = first;
        const sides = new Set<number>();
        const born = new Set<number>();
        for (let i = 0; i < 6000 && s.lap < 3; i++) {
          const at = hero.strayAt(s, w, h);
          const radius = (hero.sizeOnScreen(s, w) / 2) * LIFT.scale;
          expect(at.x).toBeLessThanOrEqual(w * 0.45);
          expect(Math.abs(at.y - h / 2) - radius).toBeGreaterThan(hero.coneHalf(at.x, w, h));
          expect(at.y - radius).toBeGreaterThan(0);
          expect(at.y + radius).toBeLessThan(h);
          sides.add(s.side);
          born.add(s.x);
          const next = hero.drift(s, 0.05, w, h);
          if (next.lap === s.lap) expect(hero.strayAt(next, w, h)).toMatchObject({ y: at.y });
          else expect([hero.strayAlpha(s, at.x), hero.strayAlpha(next, 400)]).toEqual([0, 0]);
          s = next;
        }
        expect([s.lap, sides.size, born.size]).toEqual([3, 2, 3]);
      }
    }
    const s = hero.makeStraggler(0, 0);
    expect(hero.strayAlpha({ ...s, age: 0.7 }, 300)).toBeLessThan(0.35);
    expect(hero.strayAlpha({ ...s, age: 1.5 }, 300)).toBe(hero.STRAY.alpha);
    expect(hero.STRAY.alpha).toBeLessThan(hero.DEPTH.alpha[0] + 0.01);
  });

  it("flows right to left, across in about 30 seconds, tumbling, with a capped step", () => {
    const start = hero.makeSlabs(1)[0]!;
    const next = hero.flow(start, 1 / 60);
    expect(next.x).toBeLessThan(start.x);
    expect(next.y).toBe(start.y);
    expect(next.turned).toBeGreaterThan(start.turned);
    expect(hero.flow(start, 60)).toEqual(hero.flow(start, hero.MAX_STEP_S));
    for (const depth of [0, 0.5, 1]) {
      let s = { ...start, x: 1, depth };
      let seconds = 0;
      while (s.lap === start.lap) {
        s = hero.flow(s, 0.05);
        seconds += 0.05;
      }
      expect(seconds).toBeGreaterThan(25);
      expect(seconds).toBeLessThan(36);
    }
  });

  it("brings a slab that leaves on the left back on the right, as a new one from the seed", () => {
    const old = { ...hero.makeSlab(5, 0, 0.0001), lift: 1 };
    const back = hero.flow(old, 0.05);
    expect(back.id).toBe(5);
    expect(back.lap).toBe(1);
    expect(back.x).toBeGreaterThan(0.99);
    expect([back.y, back.diameter, back.depth]).not.toEqual([old.y, old.diameter, old.depth]);
    expect(back.lift).toBe(0);
    expect(hero.flow(old, 0.05)).toEqual(back);
    expect(hero.centreOf({ x: 0, y: 0 }, 1280, 700).x).toBe(-hero.MARGIN);
    expect(hero.centreOf({ x: 1, y: 0 }, 1280, 700).x).toBe(1280 + hero.MARGIN);
  });

  it("paints far slabs first, and each slab's eight faces from the back; of the two caps only one faces the viewer", () => {
    const order = hero.paintOrder(hero.makeSlabs(280)).map((s) => s.depth);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    for (const s of hero.makeSlabs(280)) {
      const faces = hero.slabFaces({ ...s, turned: 1.3 }, 20);
      expect(faces.map((f) => f.kind).sort()).toEqual(["bottom", "side", "side", "side", "side", "side", "side", "top"]);
      expect(faces.map((f) => f.z)).toEqual(faces.map((f) => f.z).sort((a, b) => a - b));
      expect(faces.filter((f) => f.kind !== "side" && f.facing).length).toBeLessThanOrEqual(1);
      expect(hero.outline(faces.flatMap((f) => f.points)).length).toBeGreaterThanOrEqual(4);
    }
    // Lying flat it shows its top, and is a hexagon of the radius asked for.
    const flat = hero.slabFaces({ ...hero.makeSlab(0, 0, 0), phase: [0, 0, 0], rates: [0, 0, 0] }, 20);
    expect(flat[7]).toMatchObject({ kind: "top", facing: true });
    expect(Math.max(...flat[7]!.points.map((p) => p.x))).toBeCloseTo(20, 0);
  });

  it("draws slabs near the pointer to it, at most 65 percent of the way, and keeps a gap", () => {
    expect(PULL).toMatchObject({ radius: 200, share: 0.65, gap: [16, 24], in: 0.35, out: 0.6 });
    expect(hero.pullAt(0)).toBe(1);
    expect(hero.pullAt(100)).toBeGreaterThan(hero.pullAt(150));
    for (const d of [200, 201, 5000]) expect(hero.pullAt(d)).toBe(0);
    for (const [w, h] of SIZES) {
      const all: hero.Slab[] = [...hero.makeSlabs(280), ...hero.makeStragglers(12)];
      for (const pointer of [{ x: w * 0.75, y: h / 2 }, { x: w * 0.3, y: h * 0.45 }, { x: w * 0.1, y: 40 }, { x: w * 0.2, y: h - 20 }]) {
        let near = 0;
        for (const s of all) {
          expect(s.gap >= 16 && s.gap <= 24).toBe(true);
          const rest = hero.restOf(s, w, h);
          const { lift, pull } = hero.pullTarget(s, pointer, w, h);
          const at = { x: rest.x + pull.x, y: rest.y + pull.y };
          const d = far(rest, pointer);
          if (d >= 200) expect({ lift, pull }).toEqual({ lift: 0, pull: { x: 0, y: 0 } });
          if (!lift) continue;
          near++;
          expect(far(at, pointer)).toBeGreaterThanOrEqual((hero.sizeOnScreen(s, w) / 2) * LIFT.scale + s.gap - 1e-6);
          // Slabs already inside the gap are moved out of it; the rest never come more than 65 percent closer.
          if (d > hero.nearest(s, w)) expect(far(at, pointer)).toBeGreaterThanOrEqual(d * 0.35 - 1e-6);
          expect(at.y).toBeLessThanOrEqual(Math.max(rest.y, h - hero.FOOT) + 1e-6);
          // A straggler comes closer too, but not into the cone.
          if (hero.isStray(s)) expect(Math.abs(at.y - h / 2)).toBeGreaterThan(hero.coneHalf(at.x, w, h));
        }
        expect(near).toBeGreaterThan(3);
      }
      // No ball: around a pointer in the cone, no more than a handful are right next to it.
      const middle = { x: w * 0.75, y: h / 2 };
      const close = all.map((s) => ({ s, t: hero.pullTarget(s, middle, w, h), r: hero.restOf(s, w, h) })).filter(({ t, r }) => far({ x: r.x + t.pull.x, y: r.y + t.pull.y }, middle) < 45);
      if (w >= 1024) expect(close.length).toBeLessThan(14);
    }
  });

  it("gets there in about 350 ms and goes back to the flow in about 600 ms", () => {
    const [w, h] = [1280, 736];
    const s = { ...hero.makeSlabs(1)[0]!, x: 0.7, y: 0.5 };
    const rest = hero.restOf(s, w, h);
    const pointer = { x: rest.x + 90, y: rest.y };
    const goal = hero.pullTarget(s, pointer, w, h);
    const after = (from: hero.Slab, to: hero.Point | null, seconds: number) => {
      let now = from;
      for (let i = 0; i < Math.round(seconds * 100); i++) now = hero.attract(now, to, 0.01, w, h);
      return now;
    };
    expect(goal.pull.x).toBeGreaterThan(20);
    expect(after(s, pointer, 0.1).pull.x).toBeLessThan(goal.pull.x * 0.7);
    const there = after(s, pointer, 0.35);
    expect(there.pull.x / goal.pull.x).toBeCloseTo(0.95, 2);
    expect(there.lift / goal.lift).toBeCloseTo(0.95, 2);
    expect(after(there, null, 0.35).pull.x).toBeGreaterThan(there.pull.x * 0.15);
    const back = after(there, null, 0.6);
    expect(back.pull.x / there.pull.x).toBeCloseTo(0.05, 2);
    expect(hero.restOf(back, w, h)).toEqual(rest);
    // Leaning the way it is drawn.
    expect(hero.slabFaces({ ...s, pull: { x: 60, y: 0 } }, 20)).not.toEqual(hero.slabFaces(s, 20));
  });

  it("draws at most six lines, between the nearest lifted pairs, and none without lifted slabs", () => {
    const at = (x: number, lift: number) => ({ x, y: 0, lift });
    expect(hero.linePairs([at(0, 0), at(10, 0), at(20, 0.1)])).toEqual([]);
    expect(hero.linePairs([at(0, 1), at(10, 0), at(30, 1), at(90, 1)])).toEqual([[0, 2], [2, 3], [0, 3]]);
    expect(hero.linePairs([0, 10, 25, 45, 70, 100].map((x) => at(x, 1)))).toEqual([[0, 1], [1, 2], [2, 3], [0, 2], [3, 4], [4, 5]]);
  });

  it("is fainter behind the words, with a soft edge", () => {
    const words = [{ left: 100, right: 500, top: 100, bottom: 300 }];
    expect(hero.quietAt({ x: 300, y: 200 }, 20, words)).toBeCloseTo(0.3, 6);
    expect(hero.quietAt({ x: 515, y: 200 }, 20, words)).toBeCloseTo(0.3, 6);
    const edge = hero.quietAt({ x: 555, y: 200 }, 20, words);
    expect(edge).toBeGreaterThan(0.3);
    expect(edge).toBeLessThan(1);
    expect(hero.quietAt({ x: 700, y: 200 }, 20, words)).toBe(1);
    expect(hero.quietAt({ x: 0, y: 0 }, 20, [])).toBe(1);
    // The colours are held back further there, so the crowded narrow end is no louder.
    expect(hero.inkAt(1)).toBe(1);
    expect(hero.inkAt(hero.QUIET.alpha)).toBeCloseTo(0.12, 6);
  });
});

describe("The hero (home page)", () => {
  const page = renderToStaticMarkup(createElement(MemoryRouter, null, createElement(Home)));
  const top = page.slice(0, page.indexOf("</header>"));
  const flowSrc = read(join(MOTION_DIR, "hero-flow.ts"));
  const css = read(join(SRC, "index.css")).replace(/\r\n/g, "\n");
  const heroCss = css.slice(css.indexOf("/* Hero field (src/site/components/hero-field.tsx"), css.indexOf("/* The cohort grid (src/site/components/cohort-grid.tsx)")).replace(/\/\*[\s\S]*?\*\//g, "");
  const count = (text: string, part: string) => text.split(part).length - 1;

  it("has each of its words once, in order, at the heading's own size, and no product screen", () => {
    const text = textOf(top);
    const words = ["Venture progression assessment", HERO, "PAVE assesses each venture across six dimensions and nine stages.", "Book a demo", "Explore the framework"];
    for (const w of words) expect(count(text, w), w).toBe(1);
    const at = words.map((w) => text.indexOf(w));
    expect(at).toEqual([...at].sort((a, b) => a - b));
    expect(top).toMatch(/<h1 class="display-xl mt-4">/);
    expect(page).not.toContain("Sample cohort grid");
  });

  it("has one canvas behind the words: hidden from assistive technology, empty, never in the pointer's way", () => {
    expect(renderToStaticMarkup(createElement(HeroField))).toBe('<canvas aria-hidden="true" class="hero-field" data-hero-field=""></canvas>');
    expect(count(top, "<canvas")).toBe(1);
    expect(top.indexOf("<canvas")).toBeLessThan(top.indexOf("data-hero-words"));
    expect(heroCss).toMatch(/\.hero-field \{\s*position: absolute;\s*inset: 0;[^}]*pointer-events: none;/);
    // Later in the same stacking context, so the words are painted over it.
    expect(top).toMatch(/<div class="hero-shell page-shell relative/);
  });

  it("runs into the climb with no line between them, and leaves the climb alone", () => {
    const climb = page.slice(page.indexOf("</header>"));
    expect(climb).toMatch(/^<\/header><section aria-labelledby="climb-heading" data-climb-mode="static" data-climb-shaded="">/);
    expect(top).not.toMatch(/border-[tby]\b/);
    expect(top.match(/<header class="([^"]*)"/)![1]).toBe("relative overflow-hidden");
    const own = ["components/hero-field.tsx", "components/hero-field-geometry.ts", "motion/hero-flow.ts"].map((f) => read(join(SRC, "site", f))).join();
    expect(own).not.toMatch(/climb/i);
    // The heading's row, as measured in the browser at 1024x700, 1280x800 and 1900x910: at least 12px below
    // the floating header (its foot at 68px, floating from 40px of scroll).
    for (const h1 of [183, 199, 250]) expect(h1 - 41 - 68).toBeGreaterThanOrEqual(12);
  });

  it("takes its colours from the tokens only", () => {
    expect([...flowSrc.matchAll(/readToken\(ctx, "([^"]+)"\)/g)].map((m) => m[1])).toEqual(["--color-canvas", "--color-ink", "--color-accent"]);
    for (const f of ["components/hero-field.tsx", "components/hero-field-geometry.ts", "motion/hero-flow.ts"]) expect(read(join(SRC, "site", f)), f).not.toMatch(/#[0-9a-f]{3,8}\b/i);
    expect(flowSrc).not.toMatch(/shadowBlur|ctx\.filter|fillText|strokeText/);
    expect(heroCss).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|infinite/i);
  });

  // A stand-in browser: enough to run the real drawing code and see what it starts and stops.
  function browser() {
    const listeners = new Map<string, unknown>();
    const target = (name: string) => ({
      addEventListener: (type: string, fn: unknown) => listeners.set(`${name}:${type}`, fn),
      removeEventListener: (type: string, fn: unknown) => listeners.get(`${name}:${type}`) === fn && listeners.delete(`${name}:${type}`),
    });
    const box = { left: 0, top: 0, right: 1280, bottom: 736, width: 1280, height: 736 };
    const calls = { clear: 0, line: 0 };
    let frames: ((t: number) => void)[] = [];
    let see: (on: boolean) => void = () => undefined;
    const gradient = { addColorStop: () => undefined };
    const ctx = new Proxy({ fillStyle: "" } as Record<string, unknown>, {
      get: (t, k) => (k === "clearRect" ? () => calls.clear++ : k === "createLinearGradient" ? () => gradient : k in t ? t[k as string] : () => undefined),
      set: (t, k, v) => {
        t[k as string] = v;
        if (k === "lineWidth" && v === 1) calls.line++;
        return true;
      },
    });
    const attrs: Record<string, string> = {};
    const canvas = { getContext: () => ctx, getBoundingClientRect: () => box, setAttribute: (k: string, v: string) => (attrs[k] = v) } as unknown as HTMLCanvasElement;
    const el = { ...target("hero"), getBoundingClientRect: () => box, querySelectorAll: () => [] } as unknown as HTMLElement;
    const doc = { ...target("document"), hidden: false, documentElement: {} };
    vi.stubGlobal("window", { devicePixelRatio: 3 });
    vi.stubGlobal("document", doc);
    vi.stubGlobal("getComputedStyle", () => ({ getPropertyValue: (n: string) => new RegExp(`${n}: (#\\w+);`).exec(css)![1] }));
    vi.stubGlobal("requestAnimationFrame", (fn: (t: number) => void) => frames.push(fn));
    vi.stubGlobal("cancelAnimationFrame", () => (frames = []));
    vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
    vi.stubGlobal("IntersectionObserver", class {
      constructor(fn: (e: { isIntersecting: boolean }[]) => void) {
        see = (on) => fn([{ isIntersecting: on }]);
      }
      observe() {}
      disconnect() {}
    });
    const run = (at: number) => {
      const now = frames;
      frames = [];
      now.forEach((f) => f(at));
    };
    return { canvas, el, doc, listeners, calls, attrs, run, see: (on: boolean) => see(on), waiting: () => frames.length };
  }
  afterEach(() => vi.unstubAllGlobals());

  it("runs its loop only while the hero is on screen and the tab is visible, at most 60 times a second", () => {
    const b = browser();
    const stop = startHeroFlow(b.canvas, b.el, { motion: true, pointer: true });
    expect(b.attrs[DRAWN_ATTR]).toBe("moving");
    expect([b.canvas.width, b.canvas.height]).toEqual([2560, 1472]);
    expect(b.waiting()).toBe(0);
    b.see(true);
    expect(b.waiting()).toBe(1);
    const before = b.calls.clear;
    for (let i = 1; i <= 240; i++) b.run((i * 1000) / 240);
    expect(b.calls.clear - before).toBeLessThanOrEqual(61);
    expect(b.calls.clear - before).toBeGreaterThan(45);
    b.see(false);
    expect(b.waiting()).toBe(0);
    b.see(true);
    b.doc.hidden = true;
    (b.listeners.get("document:visibilitychange") as () => void)();
    expect(b.waiting()).toBe(0);
    b.doc.hidden = false;
    (b.listeners.get("document:visibilitychange") as () => void)();
    expect(b.waiting()).toBe(1);
    stop();
    expect(b.waiting()).toBe(0);
    expect([...b.listeners.keys()]).toEqual([]);
  });

  it("listens to the pointer over the hero only with a mouse, and draws lines only while it is there", () => {
    const b = browser();
    startHeroFlow(b.canvas, b.el, { motion: true, pointer: true });
    expect([...b.listeners.keys()].sort()).toEqual(["document:visibilitychange", "hero:pointerleave", "hero:pointermove"]);
    b.see(true);
    for (let i = 1; i <= 30; i++) b.run(i * 17);
    expect(b.calls.line).toBe(0);
    (b.listeners.get("hero:pointermove") as (e: unknown) => void)({ clientX: 640, clientY: 360 });
    for (let i = 31; i <= 60; i++) b.run(i * 17);
    expect(b.calls.line).toBeGreaterThan(0);
    (b.listeners.get("hero:pointerleave") as () => void)();
    // The lines fade out with the slabs' way back.
    for (let i = 61; i <= 100; i++) b.run(i * 17);
    const drawn = b.calls.line;
    for (let i = 101; i <= 130; i++) b.run(i * 17);
    expect(b.calls.line).toBe(drawn);
    expect(HERO_POINTER_QUERY).toBe("(hover: hover) and (pointer: fine)");
    expect(read(join(SRC, "site", "components", "hero-field.tsx"))).toContain("pointer: window.matchMedia(HERO_POINTER_QUERY).matches");
  });

  it("on touch drifts without any pointer listener; under reduced motion draws one still picture and nothing else", () => {
    const touch = browser();
    startHeroFlow(touch.canvas, touch.el, { motion: true, pointer: false });
    touch.see(true);
    expect(touch.waiting()).toBe(1);
    expect([...touch.listeners.keys()]).toEqual(["document:visibilitychange"]);
    const still = browser();
    startHeroFlow(still.canvas, still.el, { motion: false, pointer: true });
    still.see(true);
    expect(still.waiting()).toBe(0);
    expect(still.calls.clear).toBe(1);
    expect(still.attrs[DRAWN_ATTR]).toBe("still");
    expect([...still.listeners.keys()]).toEqual([]);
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
    expect(home.indexOf("<Climb />")).toBeLessThan(home.indexOf("{/* Problem */}"));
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
    // The ball's box ends at the top's centre and turns about its own centre, one radius above it.
    expect(climbCss).toMatch(/\.climb-ball \{[^}]*top: calc\(-14 \* var\(--u\)\);[^}]*width: calc\(14 \* var\(--u\)\);\s*height: calc\(14 \* var\(--u\)\);[^}]*transform-origin: 50% 50%;/);
    expect(motion).toContain("timeline.set(ball, { x: px(top1.x), y: px(top1.y), z: 0,");
    expect(motion).toContain(".to(ball, { x: px(to.x), y: px(to.y), duration: CLIMB_TIMING.down");
    // In the squash the centre drops by what the radius loses, so the lowest point stays on the top.
    expect(SQUASH_DROP + BALL_RADIUS * SQUASH.scaleY).toBeCloseTo(BALL_RADIUS, 6);
    expect(motion).toContain(".to(ball, { ...SQUASH, y: px(to.y + SQUASH_DROP), duration: CLIMB_TIMING.squash }, land)");
    expect(motion).toContain(".to(ball, { scaleX: 1, scaleY: 1, y: px(to.y), duration: CLIMB_TIMING.squash }, land + CLIMB_TIMING.squash)");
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

  it("is pinned on every device, and static without motion, in a tiny window or without GSAP", () => {
    expect(climbMode({ motion: true, fits: true, failed: false })).toBe("pin");
    expect(climbMode({ motion: false, fits: true, failed: false })).toBe("static");
    expect(climbMode({ motion: true, fits: false, failed: false })).toBe("static");
    expect(climbMode({ motion: true, fits: true, failed: true })).toBe("static");
    // Nothing in the motion asks for the pointer or the window's width itself: stage.ts does, once for all.
    for (const p of motionSources.filter((p) => !/(stage|use-motion|hero-flow|intro-boot|intro-play)\.ts$/.test(p.name))) expect(p.text, p.name).not.toMatch(/matchMedia|_QUERY\b/);
    expect(motion).toMatch(/\.catch\(\(\) => \{\s*if \(!cancelled\) setFailed\(true\);/);
  });

  it("pins over four reserved screens, with the settings that keep the page from jumping", () => {
    expect(PIN_SCREENS).toBe(4);
    expect(motion).toMatch(/\.\.\.\(held === "gsap" \? \{ pin: el, pinSpacing: false, start: "center center" \} : \{ start: `top \$\{STAGE_TOP\}px` \}\),\s*end: \(\) => `\+=\$\{space\.offsetHeight\}`,\s*scrub: true,\s*invalidateOnRefresh: true,/);
    expect(component).toMatch(/\{mode === "pin" && <div ref=\{reserve\} \{\.\.\.\{ \[CLIMB_RESERVE_ATTR\]: "" \}\} aria-hidden="true" className="h-\[400vh\]" \/>\}\s*<\/section>/);
    expect(motion).toMatch(/ScrollTrigger\.refresh\(\);\s*const touched = [^\n]*\n\s*undo = \(\) => \{\s*timeline\.scrollTrigger\?\.kill\(true\);\s*timeline\.kill\(\);\s*gsap\.set\(touched, \{ clearProps: "all" \}\);\s*el\.removeAttribute\(READY_ATTR\);\s*ScrollTrigger\.refresh\(\);/);
    // Sizes follow the scene's width on every refresh.
    expect(motion).toContain("const px = (units: number) => () => (units * scene.clientWidth) / SCENE.width;");
  });

  it("pins a bigger scene beside a narrow text column, with tighter padding and rows, in pin mode only", () => {
    expect(component).toContain('mode === "pin" ? "lg:grid-cols-[minmax(320px,380px)_minmax(0,1fr)] py-8" : "lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] py-16 md:py-24"');
    expect(component).toContain('mode === "pin" ? "py-2" : "py-4"');
    expect(component).toContain('mode === "pin" ? "mt-6" : "mt-8"');
    expect(html).toMatch(/<div class="climb-stage page-shell grid items-center gap-10 lg:gap-16 lg:grid-cols-\[minmax\(0,1fr\)_minmax\(0,1\.1fr\)\] py-16 md:py-24">/);
    expect(html).toContain('<ol data-climb-rows="" class="max-w-[440px] mt-8">');
    expect(html).not.toMatch(/91\.06vh|py-2\b/);
    // 91.06vh wide is 86vh high at the scene's 720 / 680 ratio; at most 900px wide.
    expect(renderToStaticMarkup(createElement(ClimbStaircase, { ball: true, pinned: true }))).toContain('class="climb-scene w-full max-w-[min(900px,91.06vh)]"');
    expect(91.06 * (SCENE.height / SCENE.width)).toBeCloseTo(86, 1);
    // Pinned: the scene's column is centred and moved right towards the middle of the free space;
    // static keeps it at the column's end. The heading is capped at 44px.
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

  it("has no second version for touch: no rows to pick, no rise, no listener", () => {
    for (const src of [component, motion, css]) expect(src).not.toMatch(/data-climb-focus|"rise"|CLIMB_RISE|once: true/);
    expect(component).not.toMatch(/addEventListener|onClick|aria-pressed/);
    for (const src of [component, motion]) expect(src).not.toMatch(/mouse\w*|["']pointer\w*["']|["']touch\w*["']|\b(client|page|screen|offset|movement)[XY]\b/);
  });

  it("never loops or idles", () => {
    for (const src of [outsideBands, geometry, motion]) expect(src).not.toMatch(/repeat|yoyo|setTimeout|setInterval|requestAnimationFrame|onUpdate|snap/);
  });

  it("draws the same final view on its own", () => {
    const alone = renderToStaticMarkup(createElement(ClimbStaircase));
    expect(html.endsWith(`${alone}</div></div></section>`)).toBe(true);
  });
});

describe("The roadmap (home page)", () => {
  const names = PROFILE_DIMENSIONS.map((d) => d.name);
  const report = {
    title: REPORT_TITLE,
    body: REPORT_BODY,
    action: createElement("a", { href: "/product#profile" }, "See what's in the profile"),
    chart: createElement(SampleProfileChart),
    note: createElement(SampleTag),
  };
  const props = { heading: STEPS_HEADING, steps: STEPS, caption: DOES_HEADING, items: DOES, dimensions: PROFILE_DIMENSIONS, tiers: CHECKPOINTS, report };
  const html = renderToStaticMarkup(createElement(Roadmap, props));
  const flat = renderToStaticMarkup(createElement(Roadmap, { ...props, shaded: false }));
  const figure = renderToStaticMarkup(createElement(RoadmapObject, { names, tiers: CHECKPOINTS }));
  const page = renderToStaticMarkup(createElement(MemoryRouter, null, createElement(Home)));
  const component = read(join(SRC, "site", "components", "roadmap.tsx"));
  const geometry = read(join(SRC, "site", "components", "roadmap-geometry.ts"));
  const motion = read(join(MOTION_DIR, "roadmap-motion.tsx")).replace(/\r\n/g, "\n");
  const home = read(join(SRC, "site", "pages", "home.tsx")).replace(/\r\n/g, "\n");
  const css = read(join(SRC, "index.css")).replace(/\r\n/g, "\n");
  const roadmapCss = css.slice(css.indexOf("/* The roadmap (src/site/components/roadmap.tsx)"), css.indexOf("@media (prefers-reduced-motion: reduce)"));
  const rules = [...roadmapCss.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ selector: m[1]!.replace(/\/\*[\s\S]*?\*\//g, "").trim(), body: m[2]! }));
  const body = (selector: string) => rules.find((r) => r.selector === selector)?.body ?? "";
  const u = (v: number) => `calc(${v} * var(--u))`;
  const n2 = (v: number) => Math.round(v * 100) / 100;
  const n4 = (v: number) => Math.round(v * 10000) / 10000;

  /** The words exactly as the home page had them before the journey (home.tsx at commit 4b37168), and the
   *  profile section's as it had them before the roadmap took it over (home.tsx at commit 734272b). */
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
      ["Managers see the whole cohort.", "Stage by dimension for every startup, the proof attached, and a list of what is still missing."],
    ],
    report: "The Venture Progression Profile.",
    lede: "A PDF for each startup at each checkpoint: its stage in all six dimensions, the reasoning, the evidence relied on, the evidence missing, and suggested next actions. A cohort summary shows the change from Benchmark to Endline.",
    action: "See what's in the profile",
  };
  const questions = Object.values(DIMENSION_QUESTIONS);
  const words = [OLD.steps, OLD.does, ...OLD.stepItems.flat(), ...OLD.doesItems.flat(), OLD.report, OLD.lede, OLD.action];
  const count = (hay: string, needle: string) => hay.split(needle).length - 1;
  /** The page's text without the drawings (an SVG chart is one image to assistive technology). */
  const prose = (markup: string) => textOf(markup.replace(/<svg[\s\S]*?<\/svg>/g, ""));

  /** The floating header's lowest edge (px): its row's height plus the float offset. */
  const layout = read(join(SRC, "site", "components", "site-layout.tsx"));
  const HEADER_BOTTOM = Number(layout.match(/className="site-header sticky top-0 z-40 h-(\d+)"/)![1]) * 4 + Number(css.match(/--site-float-offset: (\d+)px;/)![1]);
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
  /** The call to action: the site's button (46px high). */
  const ACTION = 46;
  const blockHeight = (block: number, column: number) => {
    if (block <= 5) {
      const [title, copy] = OLD.stepItems[block - 1]!;
      const text = column - 44;
      return Math.max(32, wrap(title!, 16, text) * 16 * 1.3 + 6 + wrap(copy!, 14, text) * 14 * 1.55);
    }
    if (block === 6) {
      const bodies = [OLD.doesItems[0]![1]!, scoring, OLD.doesItems[2]![1]!];
      return wrap(OLD.does, 18, column) * 18 * 1.25 + 14 + OLD.doesItems.reduce((sum, [t], i) => sum + wrap(t!, 14, column) * 14 * 1.3 + 4 + wrap(bodies[i]!, 13, column) * 13 * 1.5, 0) + 2 * 12;
    }
    // The profile's blocks, beside the chart: the counter (13px), the name (32px), the question (20px), past
    // the lime line's 2px and 20px of padding.
    const text = column - 22;
    if (block < BLOCKS) {
      const d = PROFILE_DIMENSIONS[block - 7]!;
      return 13 * 1.3 + 8 + wrap(d.name, 32, text) * 32 * 1.15 + 10 + wrap(d.question, 20, text) * 20 * 1.45;
    }
    return wrap(OLD.report, 32, text) * 32 * 1.15 + 10 + wrap(OLD.lede, 20, text) * 20 * 1.45 + 20 + ACTION;
  };
  const TEXT_WIDTH = 0.21;
  type Size = { width: number; height: number; unit: number };
  /** Where the model lands in a scene (px), from its centre. */
  const screen = (camera: Camera, points: ReturnType<typeof finalPoints>, size: Size) =>
    points.map((p) => {
      const q = projectModel(p, camera);
      return { x: size.width / 2 + q.x * size.unit, y: size.height / 2 + q.y * size.unit };
    });
  /** The profile's blocks stand beside the chart: BESIDE.gap px from its right edge, centred on it. */
  const beside = (size: Size) => {
    const box = chartBox();
    const left = size.width / 2 + (box.x + box.size / 2) * size.unit + BESIDE.gap;
    return { left, width: Math.min(BESIDE.width, size.width / 2 - (box.x + box.size / 2) * size.unit - BESIDE.gap), centre: size.height / 2 + box.y * size.unit };
  };
  const textBoxes = (size: Size, gap: number): Rect[] => {
    const column = TEXT_WIDTH * size.width;
    const by = beside(size);
    return SIDES.map((side, i) => {
      if (i >= STORY) {
        const h = blockHeight(i + 1, by.width);
        return { left: by.left - gap, right: by.left + by.width, top: by.centre - h / 2, bottom: by.centre + h / 2 };
      }
      const h = blockHeight(i + 1, column);
      const top = size.height / 2 - h / 2;
      return side === "left" ? { left: 0, right: column + gap, top, bottom: top + h } : { left: size.width - column - gap, right: size.width, top, bottom: top + h };
    });
  };

  /** Every billboard shown at t, as a box on screen (px in the scene), with its text's size on screen: plain
   *  text centred over its anchor, a tier's name LABEL.gap px above it and a tower's number or name its rise
   *  (riseAt: NAME_GAP on screen over the tower's top), LABEL.line high; the width from average glyphs (sentence case, and the tiers' capitals with their
   *  letter-spacing, both measured at a heavier weight than the 400 they use), wide of the real ones, plus 3px. */
  type Label = { id: string; box: Rect; font: number; text: boolean };
  const markWidth = (text: string) => text.length * LABEL.font * 0.56 + 3;
  const tierWidth = (text: string) => text.length * LABEL.font * (0.68 + TIER_LABEL.track) + 3;
  const labelsAt = (t: number, size: Size): Label[] => {
    const camera = cameraAt(t);
    const at = (p: Point3, bill: Bill) => {
      const q = projectModel(p, camera);
      return { x: size.width / 2 + q.x * size.unit, y: size.height / 2 + q.y * size.unit, f: q.scale * billScaleAt(bill, t) };
    };
    const out: Label[] = [];
    const above = (id: string, a: { x: number; y: number; f: number }, w: number, rise: number = LABEL.gap) => {
      const bottom = a.y - rise * a.f;
      out.push({ id, box: { left: a.x - (w * a.f) / 2, right: a.x + (w * a.f) / 2, top: bottom - LABEL.line * a.f, bottom }, font: LABEL.font * a.f, text: true });
    };
    for (const i of DIMENSIONS) {
      const shown = towerLabel(i, t);
      if (shown.name <= 0 && shown.number <= 0) continue;
      const a = at(towerAnchor(i, t), `tower-${i}`);
      if (shown.name > 0) above(`name ${i}`, a, markWidth(names[dimensionOf(i)]!), riseAt(i, t, size.unit));
      else above(`number ${i}`, a, markWidth(String(dimensionOf(i) + 1)), riseAt(i, t, size.unit));
    }
    for (let k = 0; k < 3; k++) if (noteOpacity(k, t) > 0) above(`tier ${k}`, at(noteAnchor(k, t), `note-${k}` as Bill), tierWidth(CHECKPOINTS[k]!));
    if (dotOpacity(t) > 0)
      for (let k = 0; k < 3; k++) {
        const a = at(dotAnchor(k, t), `dot-${k}` as Bill);
        out.push({ id: `dot ${k}`, box: { left: a.x - DOT / 2 - 1, right: a.x + DOT / 2 + 1, top: a.y - DOT / 2 - 1, bottom: a.y + DOT / 2 + 1 }, font: 0, text: false });
      }
    return out;
  };
  const meet = (a: Rect, b: Rect, gap = 0) => a.left < b.right + gap && b.left < a.right + gap && a.top < b.bottom + gap && b.top < a.bottom + gap;
  const corners = (r: Rect) => [
    { x: r.left, y: r.top },
    { x: r.right, y: r.top },
    { x: r.right, y: r.bottom },
    { x: r.left, y: r.bottom },
  ];
  /** Each tier on screen at t (px in the scene): its towers and the whole tier (plate and towers), as hulls. */
  const tiersAt = (t: number, size: Size) => {
    const camera = cameraAt(t);
    const at = (p: Point3) => {
      const q = projectModel(p, camera);
      return { x: size.width / 2 + q.x * size.unit, y: size.height / 2 + q.y * size.unit };
    };
    return [0, 1, 2].map((k) => {
      const o = k === 0 ? { x: 0, y: 0, z: 0 } : tierAt(k as 1 | 2, t);
      const height = (i: number) => (k === 2 ? heightAt(i, t) : [REVIEWED, MIDLINE][k]![i]!);
      const ring = (c: { x: number; y: number }, r: number, z: number) => hexCorners(r).map((p) => at({ x: c.x + p.x + o.x, y: c.y + p.y + o.y, z: z + o.z }));
      const towers = DIMENSIONS.map((i) => hull([...ring(columnAt(i), 26, SLAB), ...ring(columnAt(i), 26, SLAB + height(i) * NOTCH)]));
      return { towers, all: hull([...ring({ x: 0, y: 0 }, R, 0), ...ring({ x: 0, y: 0 }, R, SLAB), ...towers.flat()]) };
    });
  };
  /** The lime line on screen at t (px in the scene), from its foot to its top. */
  const threadAt = (t: number, size: Size) => {
    const camera = cameraAt(t);
    const rad = (THREAD.angle * Math.PI) / 180;
    return [THREAD, { x: THREAD.x + THREAD.length * Math.sin(rad), y: THREAD.y, z: THREAD.z + THREAD.length * Math.cos(rad) }].map((p) => {
      const q = projectModel(p, camera);
      return { x: size.width / 2 + q.x * size.unit, y: size.height / 2 + q.y * size.unit };
    });
  };

  it("keeps the words exactly as before, each once on the page, and adds none", () => {
    expect(STEPS_HEADING).toBe(OLD.steps);
    expect(DOES_HEADING).toBe(OLD.does);
    expect(STEPS.map((s) => [s.title, s.body])).toEqual(OLD.stepItems);
    expect(DOES.map((d) => [d.title, d.body])).toEqual(OLD.doesItems);
    expect([REPORT_TITLE, REPORT_BODY]).toEqual([OLD.report, OLD.lede]);
    const pageText = prose(page);
    for (const text of [...words, "See how it works"]) expect(count(pageText, text), text).toBe(1);
    const start = page.indexOf('<section aria-labelledby="roadmap-heading"');
    // The section's text without the model (aria-hidden: its names and notes say again what the text says).
    expect(page).toContain(figure);
    // The counters are aria-hidden too: the place in the list, not words.
    const section = page
      .slice(start, page.indexOf("</section>", start))
      .replace(figure, "")
      .replace(/<span aria-hidden="true" class="roadmap-counter">\d\d \/ \d\d<\/span>/g, "");
    // Each dimension's name and question once in the roadmap, and its question nowhere else on the page.
    for (const d of PROFILE_DIMENSIONS) {
      expect(count(prose(section), d.question), d.question).toBe(1);
      expect(count(prose(section), d.name), d.name).toBe(1);
      expect(count(pageText, d.question), d.question).toBe(1);
    }
    const steps = OLD.stepItems.map(([t, b], i) => `${stepNumber(i)}${t}${b}`).join("");
    const dimensions = PROFILE_DIMENSIONS.map((d) => `${d.name}${d.question}`).join("");
    expect(prose(section)).toBe(`${OLD.steps}See how it works${steps}${OLD.does}${OLD.doesItems.flat().join("")}Sample data${dimensions}${OLD.report}${OLD.lede}${OLD.action}Explore the framework`);
    // The profile's link, as it was.
    expect(section).toMatch(/<a [^>]*href="\/product#profile"[^>]*>See what&#x27;s in the profile<\/a>/);
    // The roadmap's own files hold no words and no stage wording; the model's only text is aria-hidden.
    for (const src of [component, geometry, motion, roadmapCss]) {
      for (const text of [...words, ...questions, ...names]) expect(src.includes(text), text).toBe(false);
      expect(src).not.toMatch(/\b(Explore|Validate|Scale)\b/);
      expect(src).not.toMatch(/\blevels?\b/i);
    }
    expect(figure).toMatch(/^<div aria-hidden="true" class="roadmap-object"/);
    expect(figure).not.toMatch(/<text|<title|<desc|<foreignObject/);
  });

  it("is real ordered lists in reading order, the profile once, with the model and the chart's marks hidden", () => {
    expect(html).toMatch(/^<section aria-labelledby="roadmap-heading"[^>]*><div[^>]*><div[^>]*><h2 id="roadmap-heading"/);
    for (const list of ["roadmap-steps", "roadmap-items", "roadmap-dimensions"]) expect(html.match(new RegExp(`<ol class="${list}">`, "g")), list).toHaveLength(1);
    expect([...html.matchAll(/class="roadmap-block[^"]*" data-roadmap-block="(\d+)"/g)].map((m) => Number(m[1]))).toEqual(Array.from({ length: BLOCKS }, (_, i) => i + 1));
    expect(html).toMatch(/<div role="group" aria-labelledby="roadmap-caption" class="roadmap-block roadmap-closing" data-roadmap-block="6"><div class="roadmap-text" data-roadmap-text=""><p id="roadmap-caption" class="roadmap-caption">/);
    expect(html).toMatch(/<div role="group" aria-labelledby="roadmap-report" class="roadmap-block roadmap-closing" data-roadmap-block="13"><div class="roadmap-text" data-roadmap-text=""><h3 id="roadmap-report" class="roadmap-caption">/);
    for (const [t] of OLD.doesItems) expect(html).toContain(`<h3 class="roadmap-item-title">${t}</h3>`);
    for (const [t] of OLD.stepItems) expect(html).toContain(`<p class="roadmap-title">${t}</p>`);
    // Each dimension's block: its counter (generated from its place: 01 / 06 to 06 / 06, aria-hidden), name, question.
    PROFILE_DIMENSIONS.forEach((d, i) =>
      expect(html).toContain(
        `<li class="roadmap-block roadmap-dimension" data-roadmap-block="${7 + i}"><div class="roadmap-text" data-roadmap-text=""><span aria-hidden="true" class="roadmap-counter">0${i + 1} / 06</span><p class="roadmap-title">${d.name}</p><p class="roadmap-copy">${d.question}</p>`,
      ),
    );
    expect(component).toContain("{`${stepNumber(i)} / ${stepNumber(dimensions.length - 1)}`}");
    // Hidden: the model, the chart's lit corners, the copy of the chart that carries its active name, the
    // counters (the chart is one image with its own label), nothing else.
    const chartHidden = renderToStaticMarkup(createElement(SampleProfileChart)).match(/aria-hidden="true"/g)?.length ?? 0;
    expect(html.match(/aria-hidden="true"/g)!.length).toBe(3 + 6 + 2 * chartHidden + (renderToStaticMarkup(createElement(SampleTag)).match(/aria-hidden="true"/g)?.length ?? 0));
    expect(html).toContain('<div aria-hidden="true" class="roadmap-object" data-roadmap-object="">');
    expect(html).toContain('<span aria-hidden="true" class="roadmap-vertices">');
    expect(html).toContain('<div aria-hidden="true" class="roadmap-chart-names">');
    // One image for assistive technology: the copy is inside an aria-hidden box.
    const copy = html.slice(html.indexOf('<div aria-hidden="true" class="roadmap-chart-names">'));
    expect(html.match(/role="img"/g)).toHaveLength(2);
    expect(copy.match(/role="img"/g)).toHaveLength(1);
    // Reading order: the model, the steps, the closing, the chart, the dimensions, the profile.
    const order = ['class="roadmap-object"', 'class="roadmap-steps"', 'data-roadmap-block="6"', "data-roadmap-chart", 'class="roadmap-dimensions"', 'data-roadmap-block="13"'].map((s) => html.indexOf(s));
    expect(order.every((at, i) => at > -1 && (i === 0 || at > order[i - 1]!)), order.join(" ")).toBe(true);
    // The text is never removed from the page: no display: none and no visibility on the text.
    // (The aria-hidden copy of the chart shows only its names: it hides the rest of its drawing.)
    for (const r of rules.filter((r) => /roadmap-(block|text|steps|closing|caption|items|title|copy|chip|item|dimension|report|action|chart)/.test(r.selector) && !r.selector.startsWith(".roadmap-chart-names")))
      expect(r.body, r.selector).not.toMatch(/display: none|visibility/);
    expect(home.indexOf("<Roadmap")).toBeGreaterThan(home.indexOf("{/* Problem */}"));
    expect(home.indexOf("<Roadmap")).toBeLessThan(home.indexOf("{/* Proof from the field"));
  });

  it("replaces the separate profile section: its words, link and chart live on in the roadmap, the old window and its code are gone", () => {
    expect(home).not.toContain("{/* Report */}");
    expect(home).not.toMatch(/ProfilePreview|data-reveal>\s*<ProfilePreview/);
    expect(home.match(/<Roadmap\b/g)).toHaveLength(1);
    expect(home).toMatch(/report=\{\{\s*title: REPORT_TITLE,\s*body: REPORT_BODY,/);
    expect(home).toMatch(/<Link to="\/product#profile">\s*See what's in the profile\s*<\/Link>/);
    // Beside it, the framework's own link, as its section (now gone) had it.
    expect(home).toMatch(/<Button asChild>\s*<Link to="\/framework">\s*Explore the framework\s*<\/Link>\s*<\/Button>\s*<\/div>\s*\),\s*chart: <SampleProfileChart \/>/);
    expect(home).not.toMatch(/Six dimensions and nine stages make up one profile|The question it answers/);
    // The chart is the profile's own component, with the same sample.
    const visuals = read(join(SRC, "site", "components", "visuals.tsx"));
    expect(visuals).toMatch(/export function SampleProfileChart\(\) \{\s*return <ProfileChart benchmark=\{SAMPLE_BENCH\} endline=\{SAMPLE_END\} \/>;/);
    expect(visuals).toMatch(/export function ProfilePreview\(\)[\s\S]*<SampleProfileChart \/>/);
    // The other sections keep their order.
    const sections = ["{/* Problem */}", "<Roadmap", "{/* Proof from the field", "{/* Who it's for"].map((s) => home.indexOf(s));
    expect(sections.every((at, i) => at > -1 && (i === 0 || at > sections[i - 1]!))).toBe(true);
  });

  it("takes every name from the content: the six dimensions in the framework's order, the three checkpoints", () => {
    const codes = Object.keys(DIMENSION_QUESTIONS);
    expect(PROFILE_DIMENSIONS.map((d) => d.question)).toEqual(questions);
    expect(PROFILE_DIMENSIONS.map((d) => d.name)).toEqual(codes.map((code) => FRAMEWORK_DIMENSIONS.find((d) => d.code === code)!.name));
    expect(CHECKPOINTS).toEqual(["Benchmark", "Midline", "Endline"]);
    // The model writes whatever it is given: tower i carries dimension dimensionOf(i), numbered from 1.
    const fake = ["n0", "n1", "n2", "n3", "n4", "n5"];
    const marked = renderToStaticMarkup(createElement(RoadmapObject, { names: fake, tiers: ["t0", "t1", "t2"] }));
    for (const i of DIMENSIONS) {
      expect(marked).toContain(`data-rp-label="${i}"><div class="rp-bill" data-rp-bill="tower-${i}"><span class="rp-face rp-mark rp-number rp-hidden">${dimensionOf(i) + 1}</span><span class="rp-face rp-mark rp-name rp-hidden">n${dimensionOf(i)}</span>`);
      expect(columnOf(dimensionOf(i))).toBe(i);
    }
    for (let k = 0; k < 3; k++) expect(marked).toContain(`data-rp-note="${k}" data-rp-bill="note-${k}"><span class="rp-face rp-tiername">t${k}</span></div>`);
    // Step 1's numbers: 1 to 6 on the six outer cells, in the order the cells travel; none on the centre.
    const numerals = [...marked.matchAll(/data-rp-cell="(\d)">[\s\S]*?<span class="rp-face rp-numeral rp-hidden">(\d)<\/span>/g)].map((m) => [Number(m[1]), Number(m[2])]);
    expect(numerals).toEqual([1, 2, 3, 4, 5, 6].map((c) => [c, dimensionOf(c - 1) + 1]));
    expect(marked).not.toContain('data-rp-cell="0"');
    // Dimension d's tower sits where the flat profile puts its corner: at 60d - 90 degrees, top first, clockwise.
    for (let d = 0; d < 6; d++) {
      const q = projectModel({ ...columnAt(columnOf(d)), z: 0 }, { ...PROFILE, x: 0, y: 0 });
      expect(Math.round((Math.atan2(q.y, q.x) * 180) / Math.PI + 360) % 360, `dimension ${d}`).toBe((60 * d + 270) % 360);
    }
    // And each tower arrives in the framework's order.
    const arrivals = DIMENSIONS.map((i) => arrivalOf(i));
    for (let d = 1; d < 6; d++) expect(arrivals[columnOf(d)]).toBeGreaterThan(arrivals[columnOf(d - 1)]!);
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

  it("builds the model from hexagonal prisms only: a top and its sides, three tones, under 400 elements", () => {
    const elements = figure.match(/<(?!\/)[a-z]+/g)!.length;
    expect(elements).toBeLessThan(400);
    expect(elements).toBeGreaterThan(250);
    const prisms = [...figure.matchAll(/<div class="rp-prism rp-(\w+)"[^>]*>((?:<i [^>]*><\/i>){3,6})<svg class="[^"]*rp-top"[^>]*><polygon[^>]*><\/polygon><\/svg>(<svg class="[^"]*rp-cap[^"]*"[^>]*><polygon[^>]*><\/polygon><\/svg>)?<\/div>/g)];
    expect(figure.match(/class="rp-prism /g)).toHaveLength(prisms.length);
    // The base, 6 columns, 6 cells, the target, 3 ramp steps, and two outlined tiers of 7.
    expect(prisms).toHaveLength(1 + 6 + 6 + 1 + 3 + 14);
    // The six towers carry their lime caps: a second top face, just over their own.
    expect(prisms.filter((m) => m[3])).toHaveLength(6);
    const sideSets = new Set<string>();
    for (const [, look, sides] of prisms) {
      expect(["solid", "lime", "ghost", "target"]).toContain(look);
      const ks = [...sides!.matchAll(/rp-side-(\d)/g)].map((m) => Number(m[1]));
      sideSets.add(ks.join(""));
      expect([...sides!.matchAll(/rp-(mid|dark)"/g)].map((m) => m[1])).toEqual(ks.map((k) => (k % 2 ? "mid" : "dark")));
    }
    // All six sides where a prism turns or stands alone; only the front ones (FRONT_SIDES) on the cells and outlines.
    expect([...sideSets].sort()).toEqual(["012345", "0145", "015"]);
    expect(FRONT_SIDES).toEqual([5, 0, 1]);
    // Six sides stood round the centre, 60 degrees apart, at the apothem.
    for (let k = 0; k < 6; k++) expect(body(`.rp-side-${k}`)).toBe(`\n    transform: ${k ? `rotate(${60 * k}deg) ` : ""}translateY(calc(var(--r) * 0.866 * var(--u))) rotateX(-90deg);\n  `);
    expect(body(".rp-top")).toContain("transform: translateZ(calc(var(--h) * var(--u)));");
    expect(body(".rp-top polygon")).toContain("fill: var(--rp-lit);");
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
      expect(m[0], m[0]).not.toMatch(/data-rp="(?!target)|data-rp-(cell|tag|stretch|slab|ramp|ghost|label|bill|note|dot)=/);
      expect(m[3], m[0]).toMatch(/^(--r:[\d.]+;--h:[\d.]+;?)?(transform:translate3d\(calc\(-?[\d.]+ \* var\(--u\)\), calc\(-?[\d.]+ \* var\(--u\)\), calc\(-?[\d.]+ \* var\(--u\)\)\)( rotateX\(-90deg\)| rotate\(\d+deg\))?)?$/);
    }
    // The camera: the closing pose beside the text when pinned, centred in its own box otherwise.
    const cam = (c: Camera) => `transform: translate3d(${u(c.x)}, ${u(c.y)}, ${u(c.z)}) rotateX(${c.tilt}deg);`;
    expect(body(".rp-camera")).toContain(cam(CENTRED));
    expect(body('[data-roadmap-layout="pin"] .rp-camera')).toContain(cam(FINAL));
    expect(FINAL).toEqual(POSES[STORY - 1]);
    expect(body(".rp-spin")).toContain(`transform: rotate(${FINAL.yaw}deg);`);
    // The billboards face the closing camera.
    expect(body(".rp-bill")).toMatch(new RegExp(`transform: rotate\\(${-FINAL.yaw}deg\\) rotateX\\(${-FINAL.tilt}deg\\) scale\\([\\d.]+\\);`));
    expect(body('[data-rp="solid"]')).toContain(`transform: translate3d(${u(2 * TIER.x)}, 0, ${u(2 * TIER.z)});`);
    expect(body("[data-rp-midline]")).toContain(`transform: translate3d(${u(TIER.x)}, 0, ${u(TIER.z)});`);
    ENDLINE.forEach((n, i) => expect(body(`[data-rp-stretch="${i}"]`)).toContain(`transform: scaleY(${n});`));
    expect(body(".rp-thread")).toContain(`top: ${u(-THREAD.length)};`);
    expect(body(".rp-thread")).toContain(`transform: rotate(${THREAD.angle}deg);`);
    expect(body(".rp-view")).toMatch(new RegExp(`--u: min\\(100cqw / ${BOX.width}, 100cqh / ${BOX.height}\\);[\\s\\S]*perspective: calc\\(${ROADMAP_PERSPECTIVE} \\* var\\(--u\\)\\);`));
    expect(body(".roadmap-object")).toContain(`aspect-ratio: ${BOX.width} / ${BOX.height};`);
    // Gone by the final frame: the cohort and its numbers, the invitations, the ramp, the target, the slab sent back.
    expect(body(".rp-hidden")).toContain("opacity: 0;");
    expect(figure).toMatch(/data-rp-cell="1"><div class="rp-prism rp-solid"[^>]*>(<i class="rp-face rp-hidden[^>]*><\/i>){3}<svg class="rp-face rp-hidden/);
    expect(figure).toContain('<svg class="rp-face rp-tag rp-hidden" data-rp-tag="0"');
    expect(figure).toMatch(/data-rp="target"><i class="rp-face rp-hidden/);
    expect(figure.match(/data-rp-ramp="\d"><div class="rp-prism rp-lime"[^>]*><i class="rp-face rp-hidden/g)).toHaveLength(3);
    VERDICTS.forEach((v, i) => {
      const start = figure.indexOf(`data-rp-slab="${i}"`);
      const slab = figure.slice(start, figure.indexOf("</div>", start));
      const shown = [...slab.matchAll(/class="([^"]*)" data-rp-face="(\w+)"/g)].filter((m) => !m[1]!.includes("rp-hidden")).map((m) => m[2]);
      expect(shown, v).toEqual(v === "accepted" ? ["lime"] : []);
    });
    // The closing Endline: the plate, the towers with their accepted slabs, the names; not the flag, the slip
    // or the dashed slab (steps 3 and 4 show them); the caps in the towers' own tone.
    expect(figure).toContain('<i class="rp-face rp-panel rp-slip rp-hidden">');
    expect(figure).toContain('<svg class="rp-face rp-flag rp-hidden"');
    expect(figure.match(/<svg class="rp-face rp-top rp-cap rp-hidden" data-rp-cap="\d"/g)).toHaveLength(ROADMAP_LIME_CAPS_STAY ? 0 : 6);
    // The earlier tiers: solid floors in the canvas colour (nothing behind shows through), thin light edges.
    expect(body(".rp-ghost")).toMatch(/--rp-lit: var\(--color-canvas\);\s*--rp-mid: var\(--color-canvas\);\s*--rp-dark: var\(--color-canvas\);\s*--rp-edge: color-mix\(in srgb, var\(--color-ink\) 28%, var\(--color-canvas\)\);/);
    expect(body('[data-rp-verdict="weak"]')).toContain("transform: translateY(calc(6 * var(--u)));");
    // Only the pinned layout hides text, and only until GSAP takes over (block 1 shows).
    const hiding = rules.filter((r) => /opacity: 0/.test(r.body) && /roadmap-(block|text)/.test(r.selector));
    expect(hiding.map((r) => r.selector)).toEqual(['[data-roadmap-mode="pin"] .roadmap-block:not([data-roadmap-block="1"]) > .roadmap-text']);
  });

  it("acts out each step with the profile it describes, and the profile after it", () => {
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
    // The heights the towers take, by step: answered, reviewed, the Endline, then sunk into the base.
    DIMENSIONS.forEach((i) => {
      expect(heightAt(i, stepStart(3)), `tower ${i} answered`).toBeCloseTo(ANSWERED[i]!, 5);
      expect(heightAt(i, stepStart(4)), `tower ${i} reviewed`).toBeCloseTo(REVIEWED[i]!, 5);
      expect(heightAt(i, STORY * STEP), `tower ${i} at the Endline`).toBeCloseTo(ENDLINE[i]!, 5);
      expect(heightAt(i, TIMES.chartIn.at), `tower ${i} flattened`).toBeCloseTo(COLLAPSED, 5);
    });
    // The lime line passes through the middle of the weakest column in all three tiers, where its dots sit.
    const rad = (THREAD.angle * Math.PI) / 180;
    [REVIEWED, MIDLINE, ENDLINE].forEach((profile, k) => {
      const mid = { x: k * TIER.x, z: k * TIER.z + THREAD.z + (profile[WEAKEST]! * NOTCH) / 2 };
      const along = (mid.z - THREAD.z) / Math.cos(rad);
      expect(along, `tier ${k + 1}`).toBeGreaterThan(0);
      expect(along, `tier ${k + 1}`).toBeLessThanOrEqual(THREAD.length);
      expect(Math.abs(THREAD.x + along * Math.sin(rad) - (slabAt(WEAKEST).x + mid.x)), `tier ${k + 1}`).toBeLessThan(1);
      const dot = dotAnchor(k, STORY * STEP);
      expect(Math.abs(dot.x - (slabAt(WEAKEST).x + mid.x)), `dot ${k + 1}`).toBeLessThan(1);
      expect(Math.abs(dot.z - mid.z), `dot ${k + 1}`).toBeLessThan(1);
      expect(dot.y).toBe(THREAD.y);
    });
    // Each step's lines in the motion, in order.
    const story = [
      "// 1. The cohort rises",
      "timeline.to(cell, { z: 0,",
      "timeline.to(tags[n]!, { z: px(SLAB + TAG.lift), opacity: 1,",
      "// 2. The centre grows into the venture",
      "timeline.to(base, { scale: 1,",
      "timeline.to(cell, { x: px(to.x - from.x), y: px(to.y - from.y), z: px(SLAB), scale: CELL_ARRIVE,",
      "timeline.to(tags[j + 1]!, { x: px(to.x), y: px(to.y), z: px(CAP_Z),",
      "timeline.to([...columnFaces(j), caps[j]!], { opacity: 1,",
      "if (!ROADMAP_LIME_CAPS_STAY) timeline.to(caps, { opacity: 0, duration: T.capsNeutral.duration }, T.capsNeutral.at);",
      "timeline.to(stretches[i]!, { scaleY: w.to,",
      "for (const w of topTweens(i)) timeline.to(labels[i]!, { z: px((w.to - ENDLINE[i]!) * NOTCH),",
      "timeline.to(number, { opacity: 1,",
      "timeline.to(name, { opacity: 1, duration: T.labelName.duration }, swap + T.labelName.duration);",
      'timeline.to(face(slab, "neutral"), { opacity: 1,',
      "timeline.to(flag, { z: 0,",
      "// 3. The review",
      'timeline.to(face(slab, "lime"), { opacity: 1,',
      "timeline.to(slab, { y: 0,",
      'timeline.to(face(slabs[WEAKEST]!, "hollow"), { opacity: 1,',
      "timeline.to(slabs[MORE]!, { y: px(EVIDENCE.floatY), z: px(EVIDENCE.floatZ), rotation: EVIDENCE.floatTurn,",
      "timeline.to(slip, { z: 0,",
      "// 4. The plan",
      "timeline.to([...dimmed, ...faces(slip!)], { opacity: DIMMED,",
      "timeline.to(faces(target!), { opacity: 1,",
      "timeline.to(ramp, { z: 0,",
      "// 5. Midline and Endline",
      'timeline.to([...faces(flag!), ...faces(slip!), face(slabs[WEAKEST]!, "hollow")], { opacity: 0,',
      "timeline.to(ghostFaces, { opacity: 1,",
      "timeline.to(solid, { x: px(2 * TIER.x), z: px(2 * TIER.z * TIER_RISE),",
      "timeline.to(thread, { scaleY: 1, opacity: 1,",
      "notes.forEach((note, k) => timeline.to(faces(note), { opacity: 1,",
      "// 6. The tiers settle",
      "timeline.to(solid, { z: px(2 * TIER.z),",
      "timeline.to(dots.flatMap(faces), { opacity: 1,",
      "// The profile",
      "timeline.to([...marks, ...details], { opacity: 0,",
      "timeline.to(solid, { x: 0, z: 0,",
      "timeline.to(camera, { ...pose(profile),",
      "timeline.to(chart, { opacity: 1,",
      "timeline.to([vertex, chartNames[d]!], { opacity: 1,",
    ];
    let from = 0;
    for (const line of story) {
      const at = motion.indexOf(line, from);
      expect(at, line).toBeGreaterThan(-1);
      from = at;
    }
    expect(motion).toContain('import { DIMMED, climbMode, type ClimbMode } from "./climb-motion";');
    // The dimensions' corners light in turn, each with its own block.
    for (let d = 0; d < 6; d++) {
      const held = stepStart(STORY + 1 + d) + HOLD_FADE.in + HOLD_FADE.duration;
      expect(vertexOpacity(d, held), `dimension ${d}`).toBe(1);
      for (let e = 0; e < 6; e++) if (e !== d) expect(vertexOpacity(e, held)).toBe(0);
    }
  });

  it("reveals step 1 strictly in order: the centre, then cells 1 to 6 clockwise, one at a time, each with its number and invitation", () => {
    // Cell j carries number dimensionOf(j) + 1 and rises in that slot; the centre first, in slot 0.
    const slots = [0, ...[0, 1, 2, 3, 4, 5].map(slotOf)];
    expect([0, 1, 2, 3, 4, 5].map((j) => slotOf(j))).toEqual([0, 1, 2, 3, 4, 5].map((j) => dimensionOf(j) + 1));
    expect([...slots].sort()).toEqual([0, 1, 2, 3, 4, 5, 6]);
    // One after another: each cell has risen, and its invitation landed, before the next starts (scrubbed, no overlap).
    const { each, duration } = TIMES.cellsRise;
    expect(duration).toBeLessThan(each);
    expect(TIMES.tagsLand.after + TIMES.tagsLand.duration).toBeLessThanOrEqual(each);
    expect(TIMES.tagsLand.after).toBeGreaterThan(0);
    for (let k = 1; k <= 6; k++) expect(revealAt(k) - revealAt(k - 1)).toBeCloseTo(each, 9);
    expect(revealAt(6) + each).toBeLessThan(stepStart(2) - CAMERA.lead);
    // Numbers 1 to 6 run clockwise on screen from the first pose (y down: the angle grows clockwise).
    const angles = [1, 2, 3, 4, 5, 6].map((n) => {
      const j = [0, 1, 2, 3, 4, 5].find((c) => dimensionOf(c) + 1 === n)!;
      const q = projectModel({ ...CELLS[j + 1]!, z: SLAB }, { ...POSES[0]!, x: 0, y: 0 });
      const o = projectModel({ x: 0, y: 0, z: SLAB }, { ...POSES[0]!, x: 0, y: 0 });
      return (Math.atan2(q.y - o.y, q.x - o.x) * 180) / Math.PI;
    });
    const steps = angles.slice(1).map((a, i) => (a - angles[i]! + 360) % 360);
    for (const s of steps) expect(s).toBeGreaterThan(20);
    expect(steps.reduce((a, b) => a + b, 0)).toBeLessThan(360);
    // The motion: each cell, its faces (its number among them) and its invitation in its own slot.
    expect(motion).toMatch(
      /\[base!, \.\.\.cells\]\.forEach\(\(cell, n\) => \{\s*const t = revealAt\(n === 0 \? 0 : slotOf\(n - 1\)\);\s*timeline\.to\(cell, \{ z: 0, duration: T\.cellsRise\.duration, ease: "power2\.out" \}, t\);\s*timeline\.to\(faces\(cell\), \{ opacity: 1, duration: T\.cellsRise\.duration \/ 2 \}, t\);\s*timeline\.to\(tags\[n\]!, \{ z: px\(SLAB \+ TAG\.lift\), opacity: 1, duration: T\.tagsLand\.duration, ease: "power2\.in" \}, t \+ T\.tagsLand\.after\);/,
    );
    // The number is part of its cell: it rises with it. The invitation lies on the layer over the floor (so no
    // face of the floor is ever sorted over it) and the timeline puts it on its cell.
    for (let c = 1; c <= 6; c++) expect(figure).toMatch(new RegExp(`data-rp-cell="${c}">(?:(?!data-rp-cell=)[\\s\\S])*?rp-numeral`));
    expect(motion).toContain("tags.forEach((tag, i) => timeline.set(tag, { x: px(CELLS[i]!.x), y: px(CELLS[i]!.y), z: px(SLAB + TAG.lift + TAG.drop), opacity: 0 }, 0));");
  });

  it("gives the lime invitations a job: each rides its cell, which shrinks around it, and becomes its tower's lime cap, which eases to the towers' tone as the review starts (ROADMAP_LIME_CAPS_STAY)", () => {
    expect(ROADMAP_LIME_CAPS_STAY).toBe(false);
    // The invitation travels with its cell, in the same tween's time and ease, and the cell shrinks around it
    // until its top is the invitation's size: the tower's top, where the cap is.
    expect(CELL_R * CELL_ARRIVE).toBeCloseTo(TAG.r, 0);
    expect(TAG.r).toBe(COLUMN.r);
    expect(motion).toContain("timeline.to(tags[j + 1]!, { x: px(to.x), y: px(to.y), z: px(CAP_Z), duration: d, ease: \"power2.inOut\" }, t);");
    expect(CAP_Z).toBeCloseTo(SLAB + SEED * (NOTCH + CAP.lift), 1);
    // On arrival the cap shows with the tower's faces (cross-faded, the cell's faces and invitation going).
    expect(motion).toContain("timeline.to([...faces(cell), tags[j + 1]!], { opacity: 0, duration: 0.05 }, arrivalOf(j));");
    expect(motion).toContain("timeline.to([...columnFaces(j), caps[j]!], { opacity: 1, duration: 0.05 }, arrivalOf(j));");
    // The cap: a second top face over the tower's own (CAP.lift units), lime, ink edged.
    expect(body(".rp-top.rp-cap")).toContain(`transform: translateZ(calc((var(--h) + ${CAP.lift}) * var(--u)));`);
    expect(CAP.lift).toBeGreaterThan(0);
    // At the start of step 3 the caps ease to the towers' own top tone, unless the switch keeps them lime.
    expect(TIMES.capsNeutral.at).toBeLessThan(TIMES.accept.at);
    expect(TIMES.capsNeutral.at + TIMES.capsNeutral.duration).toBeLessThanOrEqual(TIMES.accept.at);
    expect(TIMES.capsNeutral.at).toBeGreaterThan(Math.max(...DIMENSIONS.map(arrivalOf)));
    expect(motion).toContain("if (!ROADMAP_LIME_CAPS_STAY) timeline.to(caps, { opacity: 0, duration: T.capsNeutral.duration }, T.capsNeutral.at);");
    expect(motion).toContain("...(ROADMAP_LIME_CAPS_STAY ? others.map((i) => caps[i]!) : []),");
    expect(component).toContain('<svg className={cn("rp-face rp-top rp-cap", !ROADMAP_LIME_CAPS_STAY && "rp-hidden")} data-rp-cap={cap}');
    // The caps sink with the towers into the base for the profile.
    expect(motion).toContain("timeline.to([...DIMENSIONS.flatMap(columnFaces), ...caps], { opacity: 0,");
    // The centre's invitation goes as the centre grows into the venture.
    expect(motion).toContain("timeline.to(tags[0]!, { opacity: 0, duration: T.centreTagOut.duration }, T.centreTagOut.at);");
  });

  it("closes on an exploded view: three floors apart, the earlier two solid outlines, no tier over another's weakest tower or its name", () => {
    const t = STORY * STEP - 0.5;
    for (const [vw, vh] of VIEWPORTS) {
      const size = stageAt(vw, vh);
      const tiers = tiersAt(t, size);
      // A higher tier is drawn over a lower one: it never covers the lower one's weakest tower.
      for (let k = 0; k < 3; k++) for (let j = k + 1; j < 3; j++) expect(polygonsMeet(tiers[j]!.all, tiers[k]!.towers[WEAKEST]!), `${vw}x${vh} tier ${j} over tier ${k}`).toBe(false);
      // Distinct gaps: each floor's plate starts above the one below's tallest tower.
      expect(TIER.z).toBeGreaterThan(SLAB + Math.max(...REVIEWED, ...MIDLINE) * NOTCH);
    }
    // Only the plate, the towers with their accepted slabs and the names on the Endline; the line and its dots stay.
    expect(TIMES.tidy.at + TIMES.tidy.duration).toBeLessThanOrEqual(TIMES.rise.at + TIMES.rise.duration);
    expect(dotOpacity(t)).toBe(1);
  });

  it("makes step 3 plain: the written reason a big ruled slip, every slab in full view, nothing sharing a plane", () => {
    // The slip: bigger than a slab, two ruled lines and a clip, ink on canvas (no lime), on a face of its own.
    expect(SLIP.width * SLIP.height).toBeGreaterThan(EVIDENCE.width * EVIDENCE.height);
    expect(body(".rp-slip")).toMatch(new RegExp(`top: ${u(-SLIP.height).replace(/[()*]/g, "\\$&")};\\s*left: ${u(-SLIP.width / 2).replace(/[()*]/g, "\\$&")};\\s*width: ${u(SLIP.width).replace(/[()*]/g, "\\$&")};\\s*height: ${u(SLIP.height).replace(/[()*]/g, "\\$&")};\\s*border: 1px solid var\\(--color-ink\\);\\s*background: var\\(--color-canvas\\);`));
    expect(figure).toContain('<i class="rp-face rp-panel rp-slip rp-hidden"><i class="rp-rule"></i><i class="rp-rule"></i><i class="rp-clip"></i></i>');
    expect(SLIP.side).not.toBe(0);
    expect(SLIP.gap).toBeGreaterThanOrEqual(2);
    expect(SLIP.lift + SLIP.height).toBeLessThan(REVIEWED[OVERRIDDEN]! * NOTCH);
    // At the review's key frame no slab and not the slip is behind another tower, and the slip faces the camera.
    expect(hiddenEvidence()).toEqual([]);
    expect(hiddenEvidence(POSES[2]!)).toEqual([]);
    const area = (points: Point3[]) => {
      const p = hull(points.map((q) => projectModel(q, POSES[2]!)));
      return Math.abs(p.reduce((s, a, i) => s + a.x * p[(i + 1) % p.length]!.y - p[(i + 1) % p.length]!.x * a.y, 0)) / 2;
    };
    const slip = reviewQuads().find((q) => q.id === "slip")!;
    expect(area(slip.points) / (SLIP.width * SLIP.height)).toBeGreaterThan(0.9);
    // The review plays out before the camera leaves.
    expect(TIMES.override.at + TIMES.override.duration + 0.1).toBeLessThanOrEqual(REVIEW_KEY);
    expect(TIMES.more.at + TIMES.more.duration).toBeLessThanOrEqual(REVIEW_KEY);
    // No two faces share a plane.
    expect(TAG.lift).toBeGreaterThanOrEqual(3);
    expect(TIMES.ghosts.at).toBeGreaterThan(TIMES.rise.at);
    expect(NUMERAL.lift).toBeGreaterThan(0);
    expect(body(".rp-side")).toContain("width: calc(var(--r) * var(--u) + 1px);");
  });

  it("gives every step its own camera, moved slowly: sine.inOut, yaw at most 12 degrees per 100px of scroll; twelve screens at most", () => {
    expect(ROADMAP_TURN_EASE).toBe("sine.inOut");
    expect(ROADMAP_PIN_SCREENS).toBeLessThanOrEqual(12);
    expect(ROADMAP_PIN_SCREENS).toBeGreaterThanOrEqual(5);
    expect(POSES).toHaveLength(STORY);
    for (let i = 1; i < POSES.length; i++) {
      const [a, b] = [POSES[i - 1]!, POSES[i]!];
      expect(a.tilt !== b.tilt || a.z !== b.z, `pose ${i + 1}`).toBe(true);
      expect(a.yaw !== b.yaw || a.x !== b.x, `pose ${i + 1}`).toBe(true);
    }
    // The profile: straight down, without turning, at the size the chart is drawn.
    expect(PROFILE).toMatchObject({ tilt: 0, yaw: FINAL.yaw });
    expect(projectModel({ x: 100, y: 0, z: SLAB }, { ...PROFILE, x: 0, y: 0 }).scale).toBeCloseTo(1, 5);
    // The blocks: six of the story, the flattening, then the six dimensions and the profile.
    expect(BLOCKS).toBe(STORY + 6 + 1);
    expect(BLOCK_AT).toHaveLength(BLOCKS);
    expect(stepStart(STORY + 1)).toBe(STORY * STEP + FLAT);
    expect(TOTAL - stepStart(BLOCKS)).toBeCloseTo(PROFILE_HOLD, 9);
    // The profile phase is slow: the flattening, each dimension and the profile's own block about a screen
    // each, each block's text fully shown for 60% of its segment or more, soft cross-fades between.
    const screens = (units: number) => (units / TOTAL) * ROADMAP_PIN_SCREENS;
    for (const units of [FLAT, DIMENSION_STEP, PROFILE_HOLD]) expect(screens(units)).toBeGreaterThanOrEqual(0.85);
    for (let b = STORY + 1; b <= BLOCKS; b++) {
      const from = stepStart(b);
      const to = b === BLOCKS ? TOTAL : stepStart(b + 1);
      let full = 0;
      for (let i = 0; i < 1000; i++) if (textOpacity(b, from + ((to - from) * (i + 0.5)) / 1000) === 1) full++;
      expect(full / 1000, `block ${b}`).toBeGreaterThanOrEqual(b === BLOCKS ? 0.8 : 0.6);
    }
    expect(HOLD_FADE.duration).toBeGreaterThanOrEqual(0.5);
    // The fastest yaw, on the shortest screen, sampled: no 100px of scroll turns the model more than 12 degrees.
    const pxPerUnit = (ROADMAP_PIN_SCREENS * 700) / TOTAL;
    const span = 100 / pxPerUnit;
    for (let t = 0; t + span <= TOTAL; t += span / 10) expect(Math.abs(cameraAt(t + span).yaw - cameraAt(t).yaw)).toBeLessThanOrEqual(12);
    // One tween moves the whole camera (pan, dolly, tilt), one the yaw, one the billboards, all eased.
    expect(motion).toContain("const pose = (c: Camera) => ({ x: px(c.x), y: px(c.y), z: px(c.z), rotationX: c.tilt });");
    expect(motion).toMatch(
      /const move = \{ duration: CAMERA\.lead \+ CAMERA\.tail, ease: TURN_EASE \};\s*timeline\.to\(camera, \{ \.\.\.pose\(next\), \.\.\.move \}, stepStart\(block\) - CAMERA\.lead\);\s*timeline\.to\(spin, \{ rotation: next\.yaw, \.\.\.move \}, stepStart\(block\) - CAMERA\.lead\);\s*timeline\.to\(bills, \{ \.\.\.facing\(next, block - 1\), \.\.\.move \}, stepStart\(block\) - CAMERA\.lead\);/,
    );
    expect(cameraAt(0)).toEqual(POSES[0]);
    expect(cameraAt(STORY * STEP)).toEqual(FINAL);
    expect(cameraAt(TOTAL)).toEqual(PROFILE);
    expect(sineInOut(0)).toBe(0);
    expect(sineInOut(1)).toBe(1);
    expect(component).toMatch(/\{mode === "pin" && <div ref=\{reserve\} \{\.\.\.\{ \[ROADMAP_RESERVE_ATTR\]: "" \}\} aria-hidden="true" className="h-\[1200vh\]" \/>\}\s*<\/section>/);
  });

  it("fills the stage at the final frame: at least 70% of the scene's height and 45% of its width (three floors, stacked)", () => {
    for (const [vw, vh] of VIEWPORTS) {
      const size = stageAt(vw, vh);
      const p = screen(FINAL, finalPoints(), size);
      const xs = p.map((q) => q.x);
      const ys = p.map((q) => q.y);
      expect((Math.max(...xs) - Math.min(...xs)) / size.width, `${vw}x${vh} width`).toBeGreaterThanOrEqual(0.45);
      expect((Math.max(...ys) - Math.min(...ys)) / size.height, `${vw}x${vh} height`).toBeGreaterThanOrEqual(0.7);
    }
    const p = screen(CENTRED, finalPoints(), { width: BOX.width, height: BOX.height, unit: 1 });
    const [left, right, top, bottom] = [Math.min(...p.map((q) => q.x)), Math.max(...p.map((q) => q.x)), Math.min(...p.map((q) => q.y)), Math.max(...p.map((q) => q.y))];
    expect(Math.min(left, top, BOX.width - right, BOX.height - bottom)).toBeGreaterThan(10);
    expect(Math.abs(left + right - BOX.width)).toBeLessThan(40);
    expect(Math.abs(top + bottom - BOX.height)).toBeLessThan(40);
  });

  it("keeps the model and the chart inside the scene and clear of every block of text shown, at 800 points of the pin, at six screen sizes", () => {
    const GAP = 12;
    for (const [vw, vh] of VIEWPORTS) {
      const size = stageAt(vw, vh);
      const boxes = textBoxes(size, GAP);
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
    // At most one block shows at a time: the last fades out before the next fades in.
    for (let i = 0; i <= 2400; i++) expect(Array.from({ length: BLOCKS }, (_, b) => b + 1).filter((b) => textOpacity(b, (TOTAL * i) / 2400) > 0).length).toBeLessThanOrEqual(1);
    expect(textOpacity(1, 0)).toBe(1);
    expect(textOpacity(BLOCKS, TOTAL)).toBe(1);
    expect(SIDES).toEqual(["left", "right", "left", "right", "left", "right", ...Array(7).fill("right")]);
    expect(motion).toContain("timeline.to(texts[block - 2]!, { opacity: 0, y: -TEXT_SHIFT, duration: into.duration }, stepStart(block) - into.out);");
    expect(motion).toContain("timeline.to(texts[block - 1]!, { opacity: 1, y: 0, duration: into.duration }, stepStart(block) + into.in);");
    for (let b = 2; b <= BLOCKS; b++) expect(fadeInto(b).out, `block ${b}`).toBeGreaterThanOrEqual(fadeInto(b).duration);
    expect(FADE.out).toBeGreaterThan(FADE.duration);
    expect(TEXT_SHIFT).toBeLessThanOrEqual(16);
  });

  it("keeps every name and dot on the model inside the scene, clear of each other, the tiers' names, the text, the heading and header, the line and the other tiers, at 12px or more, at 800 points of the pin, at six screen sizes", () => {
    const GAP = 12;
    // The labels are plain text, no pills, borders or leader lines: the sizes the estimate uses are the CSS's.
    expect(body(".rp-mark,\n  .rp-tiername")).toMatch(
      new RegExp(`^\\s*flex: none;\\s*color: var\\(--color-ink-soft\\);\\s*font-size: ${LABEL.font}px;\\s*font-weight: 400;\\s*line-height: ${LABEL.line}px;\\s*white-space: nowrap;\\s*$`),
    );
    expect(body(".rp-mark")).toMatch(/^\s*letter-spacing: 0\.01em;\s*$/);
    expect(body(".rp-tiername")).toMatch(new RegExp(`^\\s*margin-bottom: ${LABEL.gap}px;\\s*letter-spacing: ${TIER_LABEL.track}em;\\s*text-transform: uppercase;\\s*$`));
    // Sentence case for the names.
    expect(body(".rp-name")).toContain("text-transform: lowercase;");
    expect(body(".rp-name::first-letter")).toContain("text-transform: uppercase;");
    expect(roadmapCss).not.toMatch(/(?<!data-)rp-(pill|note|leader|corner)\b|data-rp-side/);
    expect(figure).not.toMatch(/(?<!data-)rp-(pill|note|leader|corner)\b|data-rp-side/);
    expect(roadmapCss).not.toMatch(/text-shadow|glow/);
    expect(body(".rp-linedot")).toContain(`width: ${DOT}px;`);
    // A tier's name sits over its plate's back edge (facing away at the closing yaw), riding its tier.
    expect(Math.cos(((TIER_LABEL.edge + FINAL.yaw) * Math.PI) / 180)).toBeLessThan(0.5);
    expect(Math.sin(((TIER_LABEL.edge + FINAL.yaw) * Math.PI) / 180)).toBeLessThan(-0.8);
    let checked = 0;
    for (const [vw, vh] of VIEWPORTS) {
      const size = stageAt(vw, vh);
      const boxes = textBoxes(size, GAP);
      const heading = { left: 0, right: size.width, top: -1000, bottom: -GAP };
      const problems: string[] = [];
      let smallest = Infinity;
      for (let i = 0; i <= 800; i++) {
        const t = (TOTAL * i) / 800;
        const labels = labelsAt(t, size);
        const tiers = labels.some((l) => l.id.startsWith("tier")) ? tiersAt(t, size) : [];
        const line = t >= TIMES.thread.at + TIMES.thread.duration && t < TIMES.annotationsOut.at ? threadAt(t, size) : null;
        for (const l of labels) {
          if (l.text) smallest = Math.min(smallest, l.font);
          if (l.box.left < 0 || l.box.right > size.width || l.box.top < 0 || l.box.bottom > size.height) problems.push(`${l.id} outside at ${t.toFixed(2)}`);
          if (meet(l.box, heading)) problems.push(`${l.id} on the heading at ${t.toFixed(2)}`);
          boxes.forEach((box, b) => {
            if (textOpacity(b + 1, t) > 0 && meet(l.box, box)) problems.push(`${l.id} on block ${b + 1} at ${t.toFixed(2)}`);
          });
          // Nothing else crosses the lime line.
          if (l.text && line && polygonMeetsRect([line[0]!, line[1]!, { x: line[1]!.x + 0.01, y: line[1]!.y }], l.box)) problems.push(`${l.id} on the line at ${t.toFixed(2)}`);
          // A tier's name is clear of its own towers and of the other tiers.
          if (l.id.startsWith("tier")) {
            const k = Number(l.id.split(" ")[1]);
            tiers.forEach((tier, j) => {
              if (j === k) tier.towers.forEach((tower, i) => polygonsMeet(tower, corners(l.box)) && problems.push(`${l.id} on its tower ${i} at ${t.toFixed(2)}`));
              else if (polygonsMeet(tier.all, corners(l.box))) problems.push(`${l.id} on tier ${j} at ${t.toFixed(2)}`);
            });
          }
        }
        for (let a = 0; a < labels.length; a++)
          for (let b = a + 1; b < labels.length; b++) {
            const [p, q] = [labels[a]!, labels[b]!];
            // Marks without text among themselves may touch.
            if (!p.text && !q.text) continue;
            if (meet(p.box, q.box, 3)) problems.push(`${p.id} on ${q.id} at ${t.toFixed(2)}`);
          }
        checked += labels.length;
      }
      expect(problems.slice(0, 5), `${vw}x${vh}`).toEqual([]);
      // The model's labels are decorative (aria-hidden) and may be 12px; all other text is 13px or more.
      expect(smallest, `${vw}x${vh} smallest text`).toBeGreaterThanOrEqual(12);
    }
    expect(checked).toBeGreaterThan(8000);
    // A tower's number and its name are never both shown: the number fades out before the name fades in.
    for (const i of DIMENSIONS)
      for (let k = 0; k <= 4000; k++) {
        const shown = towerLabel(i, (TOTAL * k) / 4000);
        expect(Math.min(shown.number, shown.name), `tower ${i}`).toBe(0);
      }
    expect(motion).toContain("timeline.to(name, { opacity: 1, duration: T.labelName.duration }, swap + T.labelName.duration);");
    expect(motion).toContain("timeline.to(number, { opacity: 0, duration: T.labelName.duration }, swap);");
    // Each label shows while its tower or tier does: the names from their arrival into step 5, the notes
    // as their tier appears, the dots at the settle.
    for (const i of DIMENSIONS) {
      expect(towerLabel(i, arrivalOf(i) - 0.01)).toMatchObject({ number: 0, name: 0 });
      expect(towerLabel(i, stepStart(5)).name).toBeCloseTo(1, 9);
      expect(towerLabel(i, STORY * STEP).name).toBe(0);
      expect(towerLabel(i, TIMES.flatten.at + 1).name).toBe(0);
    }
    for (let k = 0; k < 3; k++) {
      expect(noteOpacity(k, TIMES.notes[k]!.at)).toBe(0);
      expect(noteOpacity(k, STORY * STEP)).toBe(1);
    }
    expect(TIMES.notes[0]!.at).toBeLessThan(TIMES.notes[1]!.at);
    expect(TIMES.notes[1]!.at).toBeLessThan(TIMES.notes[2]!.at);
    expect(dotOpacity(STORY * STEP)).toBe(1);
    // Step 1's numbers on the cells: 13px or more on screen.
    for (const [vw, vh] of VIEWPORTS) {
      const size = stageAt(vw, vh);
      for (let j = 1; j <= 6; j++) {
        const q = projectModel({ ...CELLS[j]!, z: SLAB }, POSES[0]!);
        expect(NUMERAL.font * size.unit * q.scale, `${vw}x${vh} number ${j}`).toBeGreaterThanOrEqual(13);
      }
    }
    expect(body(".rp-numeral")).toContain(`font-size: ${u(NUMERAL.font)};`);
  });

  it("flattens into the profile chart: the chart sits exactly on the flat hexagon, its corners where the model's are", () => {
    const box = chartBox();
    expect(CHART).toEqual({ box: 300, ring: 300 / 2 - 44 });
    // The pinned chart's box in the CSS is chartBox() from the scene's centre, in the scene's units.
    const chart = body('[data-roadmap-layout="pin"] .roadmap-chart');
    expect(chart).toContain(`--u: min(100cqw / ${BOX.width}, 100cqh / ${BOX.height});`);
    const value = (name: string) => Number(chart.match(new RegExp(`${name}: calc\\(50% \\+ (-?[\\d.]+) \\* var\\(--u\\)\\);`))![1]);
    expect(Math.abs(value("top") - (box.y - box.size / 2))).toBeLessThanOrEqual(0.01);
    expect(Math.abs(value("left") - (box.x - box.size / 2))).toBeLessThanOrEqual(0.01);
    expect(chart).toContain(`width: ${u(n2(box.size))};`);
    expect(chart).toContain("opacity: 0;");
    expect(body('[data-roadmap-layout="pin"] .roadmap-body')).toContain("container-type: size;");
    // The chart's ring is the base's corners, seen from the profile camera.
    const corners = hexCorners(R).map((p) => projectModel({ ...p, z: SLAB }, PROFILE));
    const radius = Math.max(...corners.map((p) => Math.hypot(p.x - PROFILE.x, p.y - PROFILE.y)));
    expect(Math.abs((radius * CHART.box) / box.size - CHART.ring)).toBeLessThan(CHART.ring * 0.08);
    // Each corner's highlight sits on its corner of the chart: 60d - 90 degrees, on the ring.
    for (let d = 0; d < 6; d++) {
      const a = ((60 * d - 90) * Math.PI) / 180;
      const [top, left] = [(CHART.box / 2 + CHART.ring * Math.sin(a)) / CHART.box, (CHART.box / 2 + CHART.ring * Math.cos(a)) / CHART.box];
      expect(body(`[data-roadmap-vertex="${d}"]`)).toMatch(new RegExp(`top: ${n4(top * 100)}%;\\s*left: ${n4(left * 100)}%;`));
    }
    expect(body(".roadmap-vertex")).toMatch(/border: 1\.5px solid var\(--color-ink\);[\s\S]*background: var\(--color-accent\);\s*opacity: 0;/);
    // The chart comes in after the towers have sunk and the camera looks straight down; the base goes after.
    expect(TIMES.chartIn.at).toBeGreaterThanOrEqual(TIMES.collapse.at + TIMES.collapse.duration);
    expect(TIMES.chartIn.at).toBeGreaterThanOrEqual(TIMES.flatten.at + TIMES.flatten.duration - 0.5);
    expect(TIMES.baseOut.at).toBeGreaterThan(TIMES.chartIn.at);
    expect(TIMES.chartIn.at + TIMES.chartIn.duration).toBeLessThanOrEqual(stepStart(STORY + 1) + fadeInto(STORY + 1).in + 0.01);
  });

  it("fits the pinned stage in the window below the header at every size: the heading row 12px or more below it, the scene in the rest, text of 13px or more", () => {
    // Text of 13px or more; only the model's decorative labels (aria-hidden) are 12px.
    let sized = 0;
    for (const r of rules.filter((r) => /font-size: \d/.test(r.body))) {
      const size = Number(r.body.match(/font-size: (\d+(?:\.\d+)?)px/)![1]);
      expect(size, r.selector).toBeGreaterThanOrEqual(r.selector === ".rp-mark,\n  .rp-tiername" ? 12 : 13);
      sized++;
    }
    expect(sized).toBeGreaterThanOrEqual(6);
    expect(TEXT_WIDTH).toBeLessThanOrEqual(0.24);
    expect(body('[data-roadmap-layout="pin"] .roadmap-block')).toContain(`width: ${TEXT_WIDTH * 100}%;`);
    // The heading row clears the floating header by 12px or more (the stage's top, plus its py-4).
    expect(HEADER_BOTTOM).toBe(74);
    expect(ROADMAP_TOP + 16 - HEADER_BOTTOM).toBeGreaterThanOrEqual(12);
    for (const [vw, vh] of VIEWPORTS) {
      const size = stageAt(vw, vh);
      expect(OLD.steps.length * size.heading * 0.5 + 24 + 170, `${vw}x${vh} heading`).toBeLessThanOrEqual(size.width);
      expect(size.height, `${vw}x${vh} scene`).toBeGreaterThan(0.7 * vh);
      for (let b = 1; b <= STORY; b++) expect(blockHeight(b, TEXT_WIDTH * size.width), `${vw}x${vh} block ${b}`).toBeLessThanOrEqual(size.height);
      // The chart in the scene, a little left of centre; the profile's blocks right beside it, inside the scene.
      const box = chartBox();
      const [left, right, top, bottom] = [size.width / 2 + (box.x - box.size / 2) * size.unit, size.width / 2 + (box.x + box.size / 2) * size.unit, size.height / 2 + (box.y - box.size / 2) * size.unit, size.height / 2 + (box.y + box.size / 2) * size.unit];
      expect(Math.min(left, top, size.height - bottom), `${vw}x${vh} chart`).toBeGreaterThanOrEqual(0);
      expect((left + right) / 2, `${vw}x${vh} chart`).toBeLessThan(size.width / 2);
      const by = beside(size);
      expect(by.left - right).toBeCloseTo(BESIDE.gap, 5);
      expect(by.width, `${vw}x${vh} beside`).toBeGreaterThanOrEqual(300);
      expect(by.left + by.width).toBeLessThanOrEqual(size.width);
      for (let b = STORY + 1; b <= BLOCKS; b++) expect(blockHeight(b, by.width), `${vw}x${vh} block ${b}`).toBeLessThanOrEqual(size.height);
    }
    // The profile's blocks in the CSS: beside the chart's right edge (chartBox) by BESIDE.gap, at most BESIDE.width wide.
    const edge = n2(chartBox().x + chartBox().size / 2);
    expect(body('[data-roadmap-layout="pin"] :is(.roadmap-dimension, .roadmap-report > .roadmap-closing)')).toMatch(
      new RegExp(`--u: min\\(100cqw / ${BOX.width}, 100cqh / ${BOX.height}\\);\\s*left: calc\\(50% \\+ ${edge} \\* var\\(--u\\) \\+ ${BESIDE.gap}px\\);\\s*width: min\\(${BESIDE.width}px, calc\\(50% - ${edge} \\* var\\(--u\\) - ${BESIDE.gap}px\\)\\);`),
    );
    // Larger and clearer: a 13px counter, the name at 32px and 600, the question at 20px on 1.45, a 2px lime line on the left.
    expect(body(".roadmap-counter")).toMatch(/font-size: 13px;/);
    expect(body(".roadmap-dimension .roadmap-title,\n  .roadmap-report .roadmap-caption")).toMatch(/font-size: 32px;\s*font-weight: 600;/);
    expect(body(".roadmap-dimension .roadmap-copy,\n  .roadmap-report .roadmap-copy")).toMatch(/font-size: 20px;\s*line-height: 1\.45;/);
    expect(body(".roadmap-dimension > .roadmap-text,\n  .roadmap-report > .roadmap-closing > .roadmap-text")).toMatch(/padding-left: 20px;\s*border-left: 2px solid var\(--color-accent\);/);
    expect(body('[data-roadmap-mode="pin"] .roadmap-stage')).toMatch(
      new RegExp(`--roadmap-top: ${ROADMAP_TOP}px;\\s*display: flex;\\s*height: calc\\(100vh - var\\(--roadmap-top\\)\\);\\s*max-height: calc\\(100vh - var\\(--roadmap-top\\)\\);\\s*flex-direction: column;`),
    );
    expect(body('[data-roadmap-mode="pin"] .roadmap-heading')).toMatch(/font-size: min\(var\(--text-display-2\), 3\.5vw, 40px\);\s*white-space: nowrap;/);
    expect(body('[data-roadmap-layout="pin"] .roadmap-body')).toMatch(/position: relative;\s*min-height: 0;\s*flex: 1 1 auto;\s*margin-top: 12px;/);
    expect(body('[data-roadmap-layout="pin"] .roadmap-object')).toMatch(/position: absolute;\s*inset: 0;/);
    expect(body('[data-roadmap-layout="pin"] .roadmap-report')).toContain("display: contents;");
    expect(component).toContain('mode === "pin" ? "py-4" : "py-16 md:py-24 xl:py-32"');
    expect(html).toMatch(/^<section [^>]*class="roadmap overflow-x-clip"/);
  });

  it("centres the model in its scene: the camera's own rule places it at the middle, no reset rule overrides that", () => {
    expect(body(".rp-camera")).toMatch(/position: absolute;\s*top: 50%;\s*left: 50%;\s*width: 0;\s*height: 0;\s*transform-style: preserve-3d;/);
    for (const r of rules) {
      const list = r.selector.split(",").map((x) => x.trim());
      if (list.includes(".rp-camera")) expect(list, r.selector).toEqual([".rp-camera"]);
      if (/\btop: 0;|\bleft: 0;/.test(r.body)) expect(r.selector).not.toMatch(/\.rp-camera\b/);
    }
    expect(body(".rp-view")).toMatch(/position: absolute;\s*inset: 0;[\s\S]*perspective-origin: 50% 50%;/);
    const p = screen(CENTRED, finalPoints(), { width: BOX.width, height: BOX.height, unit: 1 });
    const xs = p.map((q) => q.x);
    const ys = p.map((q) => q.y);
    expect(Math.abs(Math.min(...xs) + Math.max(...xs) - BOX.width) / BOX.width).toBeLessThan(0.04);
    expect(Math.abs(Math.min(...ys) + Math.max(...ys) - BOX.height) / BOX.height).toBeLessThan(0.08);
  });

  it("draws the floor, what stands on it and the labels as three layers, so nothing of the floor is sorted over a tower and nothing hides a label", () => {
    expect(body(".rp-view")).not.toContain("preserve-3d");
    const layers = [...figure.matchAll(/class="rp-camera" data-rp="camera" data-rp-layer="(\w+)"/g)].map((m) => m[1]);
    expect(layers).toEqual(["floor", "model", "labels"]);
    const [floor, rest] = figure.split('data-rp-layer="model"') as [string, string];
    const [model, labels] = rest.split('data-rp-layer="labels"') as [string, string];
    for (const part of ['class="rp-ground"', 'data-rp-cell="1"', "rp-numeral", 'data-rp="base"', 'data-rp-ghost="1"', 'data-rp-ghost="2"']) {
      expect(floor, part).toContain(part);
      expect(model + labels, part).not.toContain(part);
    }
    for (const part of ["data-rp-stretch=", "data-rp-slab=", 'data-rp="slip"', 'data-rp="flag"', 'data-rp="target"', "data-rp-ramp=", 'data-rp="thread"', "data-rp-cap=", "data-rp-tag="]) {
      expect(model, part).toContain(part);
      expect(floor + labels, part).not.toContain(part);
    }
    for (const part of ["data-rp-label=", "data-rp-note=", "data-rp-dot="]) {
      expect(labels, part).toContain(part);
      expect(floor + model, part).not.toContain(part);
    }
    // The labels ride what they name: the towers' names and the Endline's note the venture, the Midline's the Midline.
    expect(labels).toMatch(/data-rp-midline=""><div class="rp-at"[^>]*><div class="rp-bill" data-rp-note="1"/);
    expect(labels.slice(labels.indexOf('data-rp="solid"'))).toMatch(/data-rp-label="0"[\s\S]*data-rp-note="2"[\s\S]*data-rp-dot="2"/);
    expect(figure.match(/class="rp-bill"/g)).toHaveLength(BILLS.length);
    for (const bill of BILLS) expect(figure, bill).toContain(`data-rp-bill="${bill}"`);
    // All three layers move as one: the timeline takes every camera, spin and venture group, and turns every billboard.
    expect(motion).toContain(`const camera = all('[data-rp="camera"]');`);
    expect(motion).toContain(`const spin = all('[data-rp="spin"]');`);
    expect(motion).toContain(`const solid = all('[data-rp="solid"]');`);
    expect(motion).toContain('const midline = all("[data-rp-midline]");');
    expect(motion).toMatch(/camera\.length !== 3 \|\|\s*spin\.length !== 3 \|\|\s*solid\.length !== 3 \|\|\s*midline\.length !== 2 \|\|/);
    expect(motion).toContain("rotation: -c.yaw,\n            rotationX: -c.tilt,\n            scale: (_: number, bill: HTMLElement) => billScale(bill.dataset.rpBill as Bill, at),");
    expect(motion).toContain("timeline.to(bills, { ...facing(profile, STORY - 1), duration: T.flatten.duration, ease: TURN_EASE }, T.flatten.at);");
    // A billboard's scale keeps its size on screen at each pose's rest, and through step 5's rise.
    for (const bill of BILLS) {
      for (let pose = 0; pose < STORY; pose++) expect(billScale(bill, pose), `${bill} pose ${pose + 1}`).toBeGreaterThan(0);
      expect(billScaleAt(bill, RISE_HOLD.to)).toBeCloseTo(billRisen(bill), 5);
    }
    expect(motion).toContain("timeline.to(bills, { ...risen, duration: RISE_HOLD.to - RISE_HOLD.from, ease: TURN_EASE }, RISE_HOLD.from);");
  });

  it("is pinned on every device (the climb's rule); without the pin, the plain list with a small final frame, the profile below", () => {
    expect(roadmapLayout("pin", true)).toBe("pin");
    expect(roadmapLayout("pin", false)).toBe("pin");
    expect(roadmapLayout("static", true)).toBe("columns");
    expect(roadmapLayout("static", false)).toBe("list");

    expect(html).toContain('data-roadmap-layout="list"');
    expect(motion).toContain("const mode = climbMode({ motion, fits, failed });");
    expect(motion).toMatch(/\.catch\(\(\) => \{\s*if \(!cancelled\) setFailed\(true\);/);
    expect(body(".roadmap-object")).toMatch(/position: relative;\s*width: min\(100%, 360px\);\s*margin: 0 auto 24px;/);
    expect(body('[data-roadmap-layout="columns"] .roadmap-body')).toMatch(/grid-template-columns: minmax\(0, 1fr\) min\(44%, 560px\) minmax\(0, 1fr\);\s*grid-template-rows: repeat\(3, auto\);/);
    expect(body('[data-roadmap-layout="columns"] :is([data-roadmap-block="1"], [data-roadmap-block="3"], [data-roadmap-block="5"])')).toContain("grid-column: 1;");
    expect(body('[data-roadmap-layout="columns"] :is([data-roadmap-block="2"], [data-roadmap-block="4"], [data-roadmap-block="6"])')).toContain("grid-column: 3;");
    // Without the pin the profile is a normal block below the list: the chart, the six dimensions, the call to action.
    expect(body(".roadmap-report")).toContain("margin-top: 40px;");
    expect(body(".roadmap-chart")).toMatch(/position: relative;\s*width: min\(100%, 360px\);/);
    expect(body('[data-roadmap-layout="columns"] .roadmap-report')).toMatch(/display: grid;\s*grid-column: 1 \/ -1;\s*grid-row: 4;/);
    for (const r of rules.filter((r) => /roadmap-(report|chart|dimension)/.test(r.selector) && !r.selector.includes('"pin"') && !r.selector.includes("roadmap-chart-names")))
      expect(r.body, r.selector).not.toMatch(/position: absolute|opacity/);
    // The copy of the chart that carries the active name lies over the chart, only its names drawn, hidden until lit.
    expect(body(".roadmap-chart-names")).toMatch(/position: absolute;\s*inset: 0;\s*pointer-events: none;/);
    expect(body(".roadmap-chart-names svg > :not(text)")).toContain("display: none;");
    expect(body(".roadmap-chart-names text")).toMatch(/fill: var\(--color-ink\);\s*font-weight: 600;\s*opacity: 0;/);
    // The pin, as the climb's, but held below the floating header (not "center center").
    expect(motion).toMatch(/\.\.\.\(held === "gsap" \? \{ pin: el, pinSpacing: false \} : \{\}\),\s*start: `top \$\{roadmapTop\(held\)\}px`,\s*end: \(\) => `\+=\$\{space\.offsetHeight\}`,\s*scrub: true,\s*invalidateOnRefresh: true,/);
    expect(motion).toMatch(/undo = \(\) => \{\s*timeline\.scrollTrigger\?\.kill\(true\);\s*timeline\.kill\(\);\s*gsap\.set\(touched, \{ clearProps: "all" \}\);\s*el\.removeAttribute\(READY_ATTR\);\s*ScrollTrigger\.refresh\(\);/);
    expect(motion).not.toMatch(/const touched = [^;]*target/);
  });

  it("animates only transform and opacity, opacity only on faces, text and the chart, with no onUpdate, loop or timer", () => {
    const allowed = new Set(["x", "y", "z", "rotation", "rotationX", "scale", "scaleX", "scaleY", "opacity", "duration", "ease", "clearProps", "scrollTrigger", "trigger", "start", "once"]);
    const calls = [...motion.matchAll(/\.(?:to|set|from)\(\s*([^,{]+|\[[^\]]*\]),\s*\{([^}]*)\}/g)];
    const keys = calls.flatMap((m) => [...m[2]!.matchAll(/(?:^|,)\s*("?[\w-]+"?)\s*:/g)].map((k) => k[1]!));
    expect(keys.length).toBeGreaterThan(80);
    for (const k of keys) expect(allowed, k).toContain(k);
    expect(motion).not.toMatch(/\battr\s*:|setAttribute|points:|\bd:|strokeDash|\bwidth:|\bheight:|morph/i);
    // Opacity never on an element with 3D children (it would flatten them).
    const solids = /^\[?(camera|spin|solid|base|midline|slip|flag|cells|slabs|ramps|stretches|labels|bills|cell|slab|ramp|stretch|label|slabs\[\w+\]!|stretches\[\w+\]!|labels\[\w+\]!)\]?$/;
    for (const m of calls.filter((c) => /opacity/.test(c[2]!))) expect(m[1]!.trim(), m[0]).not.toMatch(solids);
    for (const r of rules.filter((r) => /opacity/.test(r.body)))
      expect(r.selector).toMatch(
        /^(\.rp-hidden|\[data-roadmap-mode="pin"\] \.roadmap-block:not\(\[data-roadmap-block="1"\]\) > \.roadmap-text|\[data-roadmap-mode="pin"\] \.roadmap-text:focus-within|\.roadmap-vertex|\.roadmap-chart-names text|\[data-roadmap-layout="pin"\] \.roadmap-chart)$/,
      );
    for (const src of [component, geometry, motion]) expect(src).not.toMatch(/repeat|yoyo|setTimeout|setInterval|requestAnimationFrame|onUpdate|snap|registerPlugin/);
    for (const src of [component, motion]) expect(src).not.toMatch(/mouse\w*|["']pointer\w*["']|["']touch\w*["']|\b(client|page|screen|offset|movement)[XY]\b/);
  });


  it("draws the names on the model as plain text: no stroke, shadow, outline, border or background behind them", () => {
    // Every rule that reaches a label, by any of its classes or its wrappers' data attributes.
    const label = rules.filter((r) => /rp-(mark|tiername|name|number)\b/.test(r.selector));
    expect(label.length).toBeGreaterThanOrEqual(6);
    for (const r of label) expect(r.body, r.selector).not.toMatch(/stroke|paint-order|shadow|outline|border|background|filter/);
    // Nor do the billboards that hold them, or the CSS anywhere in the roadmap.
    expect(body(".rp-bill")).not.toMatch(/stroke|shadow|outline|border|background|filter/);
    expect(roadmapCss).not.toMatch(/text-stroke|paint-order|text-shadow/);
    // The lightest weight the site's font already loads (its variable range starts at 100, so 400 needs no new file).
    expect(css).toMatch(/font-weight: 100 900;/);
    expect(body(".rp-mark,\n  .rp-tiername")).toContain("font-weight: 400;");
    // No name has a rule of its own (no per-name shift or lift).
    expect(roadmapCss).not.toMatch(/\[data-rp-label=/);
  });

  it("places every name by one rule in steps 2 to 4: centred over its own tower's top, its line box NAME_GAP px above the highest point of the tower's drawing on screen (the weakest's target in step 4), within 2px, at six screen sizes", () => {
    // The same code for all six: the anchor rides the top (topTweens), the rise keeps the gap (riseTweens).
    expect(motion).toContain("for (const w of topTweens(i)) timeline.to(labels[i]!, { z: px((w.to - ENDLINE[i]!) * NOTCH),");
    expect(motion).toContain('for (const w of riseTweens(i).tweens) timeline.to(all(".rp-mark", labels[i]!), { y: rise(w.to),');
    expect(motion).toContain('timeline.set(all(".rp-mark", label), { y: rise(riseTweens(i).from) }, 0)');
    expect(body(".rp-mark,\n  .rp-tiername")).not.toContain("margin");
    expect(NAME_GAP).toBe(14);
    let checked = 0;
    for (const [vw, vh] of VIEWPORTS) {
      const size = stageAt(vw, vh);
      const problems: string[] = [];
      for (let k = 0; k <= 400; k++) {
        const t = stepStart(2) + ((stepStart(5) - CAMERA.lead - stepStart(2)) * k) / 400;
        // As the target appears (half a second), the name rises with it.
        if (t > TIMES.target.at && t < TIMES.target.at + TIMES.target.duration) continue;
        const camera = cameraAt(t);
        const screen = (p: Point3) => {
          const q = projectModel(p, camera);
          return { x: size.width / 2 + q.x * size.unit, y: size.height / 2 + q.y * size.unit, scale: q.scale };
        };
        for (const i of DIMENSIONS) {
          if (towerLabel(i, t).name <= 0) continue;
          const anchor = screen(towerAnchor(i, t));
          const bottom = anchor.y - riseAt(i, t, size.unit) * anchor.scale * billScaleAt(`tower-${i}`, t);
          const top = towerTop(i, t);
          const c = columnAt(i);
          const o = tierAt(2, t);
          const centre = screen({ x: c.x + o.x, y: c.y + o.y, z: top.z + o.z });
          const edge = Math.min(...hexCorners(top.r).map((p) => screen({ x: c.x + p.x + o.x, y: c.y + p.y + o.y, z: top.z + o.z }).y));
          if (Math.abs(bottom - (edge - NAME_GAP)) > 2) problems.push(`name ${i} gap ${(edge - bottom).toFixed(1)} at ${t.toFixed(2)}`);
          if (Math.abs(anchor.x - centre.x) > 2) problems.push(`name ${i} off centre by ${(anchor.x - centre.x).toFixed(1)} at ${t.toFixed(2)}`);
          checked++;
        }
      }
      expect(problems.slice(0, 5), `${vw}x${vh}`).toEqual([]);
    }
    expect(checked).toBeGreaterThan(10000);
    // The weakest tower's top in step 4 is its target (the ramp ends at the target's top).
    expect(towerTop(WEAKEST, TIMES.target.at + 1)).toEqual({ z: SLAB + TARGET * NOTCH, r: COLUMN.r + 4 });
    expect(Math.max(...RAMP.map((step) => step.z + step.h))).toBeLessThanOrEqual(SLAB + TARGET * NOTCH + 0.01);
    expect(topTweens(WEAKEST).some((w) => w.at === TIMES.target.at)).toBe(true);
    for (const i of DIMENSIONS) if (i !== WEAKEST) expect(topTweens(i)).toEqual(heightTweens(i));
    expect(riseTweens(0).tweens.length).toBe(STORY);
  });

  it("fades the six names out in step 5 as the tiers' names arrive, keeps them hidden to the end, and shows none in the static frame", () => {
    const out = TIMES.namesOut;
    // In step 5, overlapping the tiers' names coming in (a cross-fade).
    expect(out.at).toBeGreaterThan(stepStart(5));
    expect(out.at).toBeLessThan(TIMES.notes[0]!.at);
    expect(out.at + out.duration).toBeGreaterThan(TIMES.notes[0]!.at);
    expect(out.at + out.duration).toBeLessThanOrEqual(stepStart(6));
    expect(motion).toContain("timeline.to(name, { opacity: 0, duration: T.namesOut.duration }, T.namesOut.at);");
    for (const i of DIMENSIONS) {
      // Shown through steps 2 to 4 (from its tower's arrival) and into step 5.
      for (let t = arrivalOf(i) + TIMES.labelName.delay + 2 * TIMES.labelName.duration; t <= out.at; t += 0.05) expect(towerLabel(i, t).name, `name ${i} at ${t.toFixed(2)}`).toBeCloseTo(1, 9);
      // Hidden from late step 5 on: the closing frame and the whole profile.
      for (let t = out.at + out.duration; t <= TOTAL; t += 0.05) expect(towerLabel(i, t).name, `name ${i} at ${t.toFixed(2)}`).toBe(0);
    }
    // No name overlaps a tier's name during the cross-fade, at six sizes.
    let both = 0;
    for (const [vw, vh] of VIEWPORTS) {
      const size = stageAt(vw, vh);
      for (let k = 0; k <= 100; k++) {
        const t = out.at + (out.duration * k) / 100;
        const labels = labelsAt(t, size);
        const names = labels.filter((l) => l.id.startsWith("name"));
        const tiers = labels.filter((l) => l.id.startsWith("tier"));
        if (names.length && tiers.length) both++;
        for (const n of names) for (const tier of tiers) expect(meet(n.box, tier.box, 3), `${n.id} on ${tier.id} at ${t.toFixed(2)}`).toBe(false);
      }
    }
    expect(both).toBeGreaterThan(100);
    // The static frame (reduced motion, the final frame) shows no names on the model: they start hidden.
    for (const i of DIMENSIONS) expect(figure).toContain(`<span class="rp-face rp-mark rp-name rp-hidden">`);
  });

  it("uses lime only as a fill behind ink or a drawn line, tokens only, and keeps the shading switchable", () => {
    expect(ROADMAP_SHADED).toBe(true);
    expect(flat).not.toContain("data-roadmap-shaded");
    expect(ROADMAP_TOKENS.chip).toBe("accent");
    expect(ROADMAP_TOKENS.label).toBe("ink-soft");
    expect(ROADMAP_TOKENS).not.toHaveProperty("knockout");
    expect(roadmapCss).not.toMatch(/(^|[^-])color: var\(--color-accent\)/);
    const lime = rules.filter((r) => /--color-accent/.test(r.body)).map((r) => r.selector.replace(/\s+/g, " "));
    expect(lime.sort()).toEqual(
      [
        ".rp-flag path",
        ".rp-lime",
        ".rp-slab-lime",
        ".rp-tag polygon",
        ".rp-cap polygon",
        ".rp-thread",
        ".rp-linedot",
        ".roadmap-vertex",
        "[data-roadmap-shaded] .rp-lime",
        ".roadmap-chip",
        ".roadmap-dimension > .roadmap-text, .roadmap-report > .roadmap-closing > .roadmap-text",
      ].sort(),
    );
    // The blocks' lime is a line on their left edge, never their text.
    expect(body(".roadmap-dimension > .roadmap-text,\n  .roadmap-report > .roadmap-closing > .roadmap-text")).not.toMatch(/(^|[^-])color:/);
    expect(body(".roadmap-chip")).toMatch(/background: var\(--color-accent\);\s*color: var\(--color-ink\);/);
    expect(body(".rp-lime")).toContain("--rp-edge: var(--color-ink);");
    expect(body(".rp-flag path")).toMatch(/fill: var\(--color-accent\);\s*stroke: var\(--color-ink\);/);
    // The lime tower tops and the lime hexagons of steps 1 and 2: the fill alone, no outline, no shadow (the
    // caps' edge is drawn in the fill's own lime, which Chrome needs to paint them whole; it shows no line).
    expect(body(".rp-tag polygon")).toMatch(/^\s*fill: var\(--color-accent\);\s*stroke: none;\s*$/);
    expect(body(".rp-cap polygon")).toMatch(/^\s*fill: var\(--color-accent\);\s*stroke: var\(--color-accent\);\s*stroke-width: 1;\s*vector-effect: non-scaling-stroke;\s*$/);
    for (const sel of [".rp-tag", ".rp-top.rp-cap", ".rp-tag polygon", ".rp-cap polygon"]) expect(body(sel), sel).not.toMatch(/shadow|filter|--color-ink/);
    for (const sel of [".rp-linedot", ".roadmap-vertex"]) expect(body(sel)).toMatch(/border: 1\.5px solid var\(--color-ink\);/);
    expect(body(".rp-slab")).toContain("border: 1px solid var(--color-ink);");
    const shaded = rules.filter((r) => /gradient|shadow/i.test(r.body));
    expect(shaded.map((r) => r.selector)).toEqual(["[data-roadmap-shaded] .rp-ground"]);
    expect(roadmapCss).not.toMatch(/filter|blur|drop-shadow|backdrop|#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(|oklch/i);
  });
});
