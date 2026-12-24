import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { LINE_REVEAL, LINE_REVEAL_ATTR, LineReveal, LineRevealMarkup, PENDING, isInViewport, lineIndexes, splitHighlight, splitWords } from "./line-reveal";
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
    for (const name of ["thread-line.tsx", "line-reveal.tsx"]) {
      const src = read(join(MOTION_DIR, name));
      expect(src, name).toMatch(/useEffect\(\(\) => \{\s*if \(!enabled\) return;[\s\S]*?loadGsap\(\)/);
      expect(src.match(/loadGsap\(\)/g), name).toHaveLength(1);
    }
  });
});
