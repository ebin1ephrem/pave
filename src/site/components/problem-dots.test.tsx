import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import Home from "@/site/pages/home";
import { ROADMAP_TOP } from "@/site/motion/roadmap-motion";
import { TOPS, drawProblemStill, startDotLayer, type DotState } from "@/site/motion/problem-dots-loop";
import { BEATS, PIN_SCREENS, PROBLEM_TOP, TEXT_FADE, problemMode } from "@/site/motion/problem-motion";
import { START } from "./dot-passage";
import { NEAR_MARGIN } from "./problem-dots";
import * as dots from "./problem-dots-geometry";

const SRC = join(__dirname, "..", "..");
const read = (...p: string[]) => readFileSync(join(SRC, ...p), "utf8").replace(/\r\n/g, "\n");
const LOOP = read("site", "motion", "problem-dots-loop.ts");
const MOTION = read("site", "motion", "problem-motion.tsx");
const HOST = read("site", "components", "problem-dots.tsx");
const GEOMETRY = read("site", "components", "problem-dots-geometry.ts");
const css = read("index.css");
const COUNTS = [2400, 1440] as const;

const at = (cloud: dots.Cloud, progress: number) => {
  const places = new Float32Array(cloud.count * 3);
  const forms = new Float32Array(cloud.count);
  dots.morph(cloud, progress, places, forms);
  return { places, forms };
};

describe("the problem section's dots (problem-dots-geometry.ts)", () => {
  it("has 2,400 dots, 60 percent as many on small screens and touch, two thirds of them lime, the same every time for the same seed", () => {
    expect([1280, 768, 767, 390].map((w) => dots.dotCount(w))).toEqual([2400, 2400, 1440, 1440]);
    expect(dots.dotCount(1280, true)).toBe(1440);
    for (const n of COUNTS) {
      const cloud = dots.makeCloud(n);
      expect(cloud.haze).toHaveLength(n * 3);
      expect(dots.makeCloud(n)).toEqual(cloud);
      expect(dots.makeCloud(n, dots.SEED + 1).haze).not.toEqual(cloud.haze);
      expect(Array.from({ length: n }, (_, i) => i).filter(dots.isLime)).toHaveLength((n * 2) / 3);
      // Every scene fits, and leaves some dots in the haze around it.
      for (const scene of [dots.hexagonScene(n), dots.towersScene(n), dots.sheetsScene(n).dots]) {
        expect(scene.length).toBeGreaterThan(n * 0.65);
        expect(scene.length).toBeLessThan(n * 0.95);
      }
      expect(cloud.used.map((u) => u.reduce((a, b) => a + b, 0))).toEqual([dots.hexagonScene(n).length, dots.towersScene(n).length, dots.sheetsScene(n).dots.length]);
    }
  });

  it("scene 1: a flat hexagon in six sectors, three full and three sparse (55, 30 and 12 percent), no two sparse ones side by side", () => {
    expect(dots.SECTORS).toEqual([1, 0.55, 1, 0.3, 1, 0.12]);
    dots.SECTORS.forEach((d, i) => expect(d === 1 || dots.SECTORS[(i + 1) % 6] === 1).toBe(true));
    for (const n of COUNTS) {
      const scene = dots.hexagonScene(n);
      const inside = scene.slice(0, dots.sectorDots(n).reduce((a, b) => a + b, 0));
      const found = [0, 0, 0, 0, 0, 0];
      for (const [x, , z] of inside) found[Math.floor((((Math.atan2(z, x) * 180) / Math.PI + 360) % 360) / 60)]!++;
      expect(found).toEqual(dots.sectorDots(n));
      found.forEach((f, i) => expect(f / found[0]!).toBeCloseTo(dots.SECTORS[i]!, 1));
      for (const [x, y, z] of scene) {
        expect(y).toBe(0);
        expect(Math.hypot(x, z)).toBeLessThanOrEqual(1 + 1e-9);
      }
      // The outline and the three diagonals: denser than the rows inside a full sector.
      const lines = scene.length - inside.length;
      expect(1 / (lines / 12)).toBeLessThan(Math.sqrt(Math.sqrt(3) / 4 / found[0]!));
    }
  });

  it("scene 2: three towers of clearly different heights, their feet on uneven ground and their tops level", () => {
    const heights = dots.TOWERS.map((t) => t.height).sort((a, b) => a - b);
    expect(heights).toHaveLength(3);
    for (let i = 1; i < 3; i++) expect(heights[i]! - heights[i - 1]!).toBeGreaterThan(0.25);
    const bumps = Array.from({ length: 200 }, (_, i) => dots.groundAt(Math.cos(i) * (i / 200), Math.sin(i) * (i / 200)));
    expect(Math.max(...bumps) - Math.min(...bumps)).toBeGreaterThan(0.08);
    for (const n of COUNTS) {
      const scene = dots.towersScene(n);
      for (const t of dots.TOWERS) {
        const mine = scene.filter(([x, , z]) => Math.hypot(x - t.x, z - t.z) <= dots.TOWER_R + 1e-9);
        const top = Math.max(...mine.map((d) => d[1]));
        expect(top - dots.groundAt(t.x, t.z)).toBeCloseTo(t.height, 6);
        for (const [x, y, z] of mine) expect(y).toBeGreaterThanOrEqual(Math.min(dots.groundAt(x, z), top) - 1e-9);
      }
    }
  });

  it("scene 3: five sheets of paper's shape in a crooked pile, built one by one from the bottom", () => {
    expect(dots.SHEETS).toBe(5);
    expect(dots.SHEET.length / dots.SHEET.width).toBeGreaterThan(1.25);
    expect(dots.SHEET.length / dots.SHEET.width).toBeLessThan(1.45);
    expect(new Set(dots.SHEET_OFFSETS.map((o) => o.turn)).size).toBe(5);
    for (const n of COUNTS) {
      const { dots: scene, sheet } = dots.sheetsScene(n);
      expect([...new Set(sheet)]).toEqual([0, 1, 2, 3, 4]);
      expect([...new Set(scene.map((d) => d[1]))]).toEqual([0, 1, 2, 3, 4].map((s) => s * dots.SHEET.gap));
    }
    const cloud = dots.makeCloud(1440);
    const standing = (p: number) => {
      const { forms } = at(cloud, p);
      return [0, 1, 2, 3, 4].filter((s) => [...cloud.sheet].every((own, i) => own !== s || forms[i] === 1)).length;
    };
    const part = (share: number) => dots.BUILD.from + (dots.BUILD.to - dots.BUILD.from) * share;
    expect(at(cloud, 2).forms.every((f) => f === 0)).toBe(true);
    expect([0, 0.2, 0.4, 0.6, 0.8, 1].map((s) => standing(part(s) + (s ? 1e-6 : 0)))).toEqual([0, 1, 2, 3, 4, 5]);
    expect(standing(3)).toBe(5);
    // Only forwards, for every dot, and never a sheet before the one under it.
    let last = at(cloud, 2).forms;
    for (let p = 2; p <= 3; p += 0.02) {
      const now = at(cloud, p).forms;
      now.forEach((f, i) => expect(f).toBeGreaterThanOrEqual(last[i]!));
      now.forEach((f, i) => {
        if (f > 0 && cloud.sheet[i]! > 0) expect(standing(p)).toBeGreaterThanOrEqual(cloud.sheet[i]! - 0);
      });
      last = now;
    }
  }, 20_000);

  it("stands exactly in its shape at each beat's middle, and is all haze at the boundaries", () => {
    for (const n of COUNTS) {
      const cloud = dots.makeCloud(n);
      for (const [p, scene] of [[0, 0], [0.5, 0], [1.5, 1], [3, 2]] as const) {
        const { places, forms } = at(cloud, p);
        expect(places).toEqual(cloud.targets[scene]);
        expect([...forms]).toEqual([...cloud.used[scene]]);
      }
      // The middle of beat 3: the sheets built so far stand exactly in place.
      const { places, forms } = at(cloud, 2.5);
      forms.forEach((f, i) => f === 1 && expect([...places.slice(i * 3, i * 3 + 3)]).toEqual([...cloud.targets[2].slice(i * 3, i * 3 + 3)]));
      expect(forms.filter((f) => f === 1).length).toBeGreaterThan(n * 0.2);
      for (const boundary of [1, 2]) {
        expect(at(cloud, boundary).places).toEqual(cloud.haze);
        expect(at(cloud, boundary - 1e-7).places.every((v, i) => Math.abs(v - cloud.haze[i]!) < 1e-3)).toBe(true);
      }
    }
  });

  it("loosens and forms again one dot after another, and never jumps", () => {
    const cloud = dots.makeCloud(1440);
    const { forms } = at(cloud, 1 - dots.LOOSEN.window + 0.1);
    const used = [...forms].filter((_, i) => cloud.used[0][i]);
    expect(new Set(used.map((f) => f.toFixed(2))).size).toBeGreaterThan(20);
    // Half a pixel of scrolling at 800px a screen moves no dot more than a few hundredths of a unit.
    let last = at(cloud, 0).places;
    for (let p = 0.7; p < 3; p += 1 / 1600) {
      const now = at(cloud, p).places;
      if (p > 0.7) {
        let most = 0;
        for (let i = 0; i < now.length; i++) most = Math.max(most, Math.abs(now[i]! - last[i]!));
        expect(most).toBeLessThan(0.05);
      }
      last = now;
    }
    // The same place gives the same picture, whichever way it was reached.
    expect(at(cloud, 1.2)).toEqual(at(cloud, 1.2));
  });

  it("turns the camera with the scroll: 55 to 48 degrees and 0 to 25, then low from -35 to -5, then 20 to -15, with no jumps", () => {
    const near = (p: number, pitch: number, yaw: number) => {
      const c = dots.cameraAt(p);
      expect(c.pitch, `pitch at ${p}`).toBeCloseTo(pitch, 6);
      expect(c.yaw, `yaw at ${p}`).toBeCloseTo(yaw, 6);
    };
    near(0, 55, 0);
    near(1 - dots.LOOSEN.window, 48, 25);
    near(1, 34, -5);
    near(1 + dots.LOOSEN.window, 20, -35);
    near(2 - dots.LOOSEN.window, 20, -5);
    near(2, 26, 7.5);
    near(2 + dots.LOOSEN.window, 32, 20);
    near(3, 32, -15);
    let last = dots.cameraAt(0);
    for (let p = 0; p <= 3; p += 0.005) {
      const c = dots.cameraAt(p);
      expect(Math.abs(c.yaw - last.yaw)).toBeLessThan(1);
      expect(Math.abs(c.pitch - last.pitch)).toBeLessThan(0.6);
      last = c;
    }
    // Near is bigger; from above, near is lower on the screen.
    const camera = { pitch: 50, yaw: 0, y: 0, zoom: 1 };
    const [front, back] = [dots.project([0, 0, 1], camera), dots.project([0, 0, -1], camera)];
    expect(front.scale).toBeGreaterThan(back.scale);
    expect(front.y).toBeGreaterThan(back.y);
    expect(dots.nearness(front.scale)).toBeGreaterThan(dots.nearness(back.scale));
    // About 15 percent bigger than the first version's 2.5 to 4px.
    dots.DOT.size.forEach((s, i) => expect(s / [2.5, 4][i]!).toBeCloseTo(1.15, 1));
  });

  it("puts the text left, right, left and the shape on the other side, inside its half and the stage at every size", () => {
    expect(dots.TEXT_SIDES).toEqual(["left", "right", "left"]);
    expect([0, 0.5, 1.5, 2.5, 3].map(dots.shapeX)).toEqual([0.75, 0.75, 0.25, 0.75, 0.75]);
    expect(dots.shapeX(1)).toBeCloseTo(0.5, 9);
    const cloud = dots.makeCloud(2400);
    for (const [vw, vh] of [[1024, 700], [1280, 800], [1900, 910]] as const) {
      const span = Math.min(1200, vw) - 72;
      const columns = { left: (vw - span) / 2, width: span };
      const height = vh - PROBLEM_TOP;
      // About a quarter bigger than the first version, or as much as fits its half: never less than 15 percent.
      const before = Math.min(span / 2 / 2.36, height / 2.3);
      for (const p of [0.5, 1.5, 3]) {
        const grown = dots.stagePlace(p, columns, vw, height).unit / before;
        expect(grown).toBeGreaterThan(1.15);
        expect(grown).toBeLessThanOrEqual(dots.GROW);
        if (vw === 1900) expect(grown).toBe(1.25);
      }
      for (let p = 0; p <= 3; p += 0.1) {
        const { places, forms } = at(cloud, p);
        const camera = dots.cameraAt(p);
        const { unit, x } = dots.stagePlace(p, columns, vw, height);
        const scene = dots.sceneAt(p);
        const settled = [1, 2].every((b) => Math.abs(p - b) >= dots.LOOSEN.window);
        for (let i = 0; i < cloud.count; i++) {
          const s = dots.project([places[i * 3]!, places[i * 3 + 1]!, places[i * 3 + 2]!], camera);
          if (!settled || forms[i] !== 1) continue;
          expect(Math.abs(s.x)).toBeLessThan(dots.REACH[scene]!.x);
          expect(Math.abs(s.y)).toBeLessThan(dots.REACH[scene]!.y);
          expect(Math.abs(s.y * unit)).toBeLessThanOrEqual(height / 2 - dots.MARGIN.y);
          const half = dots.TEXT_SIDES[scene] === "left" ? vw / 2 : 0;
          expect(x + s.x * unit).toBeGreaterThan(half);
          expect(x + s.x * unit).toBeLessThan(half + vw / 2);
        }
      }
    }
  }, 20_000);

  it("changes text within 400 ms of ordinary scrolling, about the boundary, with one text shown in between", () => {
    // 0.18 of a screen: 164px at the tallest size, under 400 ms at 450px a second.
    expect((2 * dots.TEXT_FADE * 910) / 450).toBeLessThan(0.4);
    for (const [p, shown] of [[0, 0], [0.5, 0], [0.9, 0], [1.1, 1], [1.9, 1], [2.1, 2], [3, 2]] as const) {
      expect([0, 1, 2].map((b) => dots.textOpacity(b, p)), String(p)).toEqual([0, 1, 2].map((b) => (b === shown ? 1 : 0)));
    }
    for (const b of [1, 2]) expect(dots.textOpacity(b - 1, b) + dots.textOpacity(b, b)).toBeCloseTo(1, 9);
  });

  it("drifts by a pixel or so when idle", () => {
    expect(dots.WOBBLE.px).toBeGreaterThanOrEqual(1);
    expect(dots.WOBBLE.px).toBeLessThanOrEqual(1.5);
    expect(dots.WOBBLE.seconds).toBeGreaterThanOrEqual(5);
    for (let s = 0; s < 20; s += 0.3) expect(Math.abs(dots.wobble(1.1, s))).toBeLessThanOrEqual(dots.WOBBLE.px);
  });
});

describe("the problem section (home page)", () => {
  const page = renderToStaticMarkup(createElement(MemoryRouter, null, createElement(Home)));
  const start = page.lastIndexOf("<section", page.indexOf("Programs collect plenty"));
  const section = page.slice(start, page.indexOf("</section>", start));
  const text = section.replace(/<[^>]+>/g, " ").replaceAll("&#x27;", "'").replace(/\s+/g, " ").trim();
  const block = css.slice(css.indexOf("/* Problem (src/site/components/problem-dots.tsx)"), css.indexOf("/* Hero field (src/site/components/hero-field.tsx"));
  const rules = block.replace(/\/\*[\s\S]*?\*\//g, "");

  it("says exactly the words it had, once each and in order, and nothing else", () => {
    expect(text).toBe(
      [
        "Programs collect plenty of data. Very little of it shows progress.",
        "Application forms, mentor notes, quarterly sheets for the funder. Each one is filled in separately, so the picture at intake never connects to the picture at exit.",
        "Scores without proof.",
        "A founder says they have customers. Nobody asked to see the invoice.",
        "Progress that cannot be compared.",
        "Every mentor judges differently, and every review starts from a blank page.",
        "Reports built by hand.",
        "When the funder asks what the program achieved, the team spends weeks assembling an answer.",
      ].join(" "),
    );
    expect([...section.matchAll(/<h3[^>]*>([^<]+)</g)].map((m) => m[1])).toEqual(["Scores without proof.", "Progress that cannot be compared.", "Reports built by hand."]);
    expect(section.match(/^<section[^>]*class="([^"]*)"/)![1]).not.toMatch(/\bbg-/);
  });

  it("without motion shows the three items one under the other, each with a still picture, no pin, reserve or ticks", () => {
    expect(section).toContain('data-problem-mode="still"');
    expect(section.match(/<li [^>]*data-problem-item="\d"/g)).toHaveLength(3);
    expect(section.match(/<canvas aria-hidden="true" class="problem-still" data-problem-still=""><\/canvas>/g)).toHaveLength(3);
    expect(section).not.toMatch(/300vh|problem-tick|dot-layer|style=/);
    // Pinned only where the climb and the roadmap are.
    const on = { motion: true, fits: true, failed: false };
    expect(problemMode(on)).toBe("pin");
    for (const off of [{ motion: false }, { fits: false }, { failed: true }]) expect(problemMode({ ...on, ...off })).toBe("still");
    // Two columns from 1024px, the middle one the other way round.
    expect(rules).toMatch(/@media \(min-width: 1024px\) \{\s*\.problem-item \{\s*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\);/);
    expect(rules).toMatch(/\.problem-item\[data-problem-item="2"\] > \.problem-text \{\s*order: 1;/);
  });

  it("pins the window less the header for three screens, at least 12px clear of it, and never cut off", () => {
    const layout = read("site", "components", "site-layout.tsx");
    const headerFoot = Number(layout.match(/className="site-header sticky top-0 z-40 h-(\d+)"/)![1]) * 4 + Number(css.match(/--site-float-offset: (\d+)px;/)![1]);
    expect(PROBLEM_TOP - headerFoot).toBeGreaterThanOrEqual(12);
    expect(rules).toMatch(new RegExp(`\\[data-problem-mode="pin"\\] \\.problem-stage \\{\\s*--problem-top: ${PROBLEM_TOP}px;\\s*position: relative;\\s*height: calc\\(100svh - var\\(--problem-top\\)\\);`));
    for (const vh of [700, 800, 910]) expect(PROBLEM_TOP + (vh - PROBLEM_TOP)).toBe(vh);
    expect(PIN_SCREENS).toBe(3);
    expect([BEATS, TEXT_FADE]).toEqual([dots.BEATS, dots.TEXT_FADE]);
    expect(HOST).toContain('className="h-[300vh]"');
    expect(MOTION).toMatch(/\.\.\.\(held === "gsap" \? \{ pin: el, pinSpacing: false \} : \{\}\),\s*start: `top \$\{PROBLEM_TOP\}px`,\s*end: \(\) => `\+=\$\{space\.offsetHeight\}`,\s*scrub: true,\s*invalidateOnRefresh: true,/);
  });

  it("switches the texts by opacity and pointer events only, so all three are always read aloud", () => {
    for (const src of [HOST, MOTION, rules]) expect(src).not.toMatch(/display: none|visibility|autoAlpha|aria-hidden=\{|\bhidden\b(?!=)|inert/);
    expect(MOTION).not.toMatch(/setTimeout|setInterval|requestAnimationFrame|repeat|yoyo/);
    expect(HOST.match(/aria-hidden="true"/g)).toHaveLength(4);
    expect(HOST).toMatch(/aria-hidden="true" className="problem-ticks"/);
  });

  it("keeps lime out of the text and the text clear of the dots; every colour is a token", () => {
    expect(rules).not.toMatch(/(^|[^-])color: var\(--color-accent/m);
    expect([...rules.matchAll(/(?:^|[^-])color: var\((--[\w-]+)\)/g)].map((m) => m[1])).toEqual(["--color-ink", "--color-muted"]);
    for (const src of [HOST, MOTION, LOOP, GEOMETRY, rules]) expect(src).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|gradient|shadowBlur/i);
    expect([...LOOP.matchAll(/token\("([^"]+)"\)/g)].map((m) => m[1])).toEqual(["--color-ink-soft", "--color-ink", "--color-accent"]);
    expect(LOOP).toContain("textOpacity(i, beat)");
  });

  it("fetches the drawing on its own, only when the section is about a window away", () => {
    expect(NEAR_MARGIN).toBe("100% 0px");
    expect([...HOST.matchAll(/import\("([^"]+)"\)/g)].map((m) => m[1])).toEqual(["@/site/motion/closing-dots", "@/site/motion/problem-dots-loop"]);
    // Near the section, or, where the layer also serves the page's ending, near that; once.
    expect(HOST).toMatch(/if \(started\) return;\s*started = true;/);
    expect(HOST).toContain('const near = [el, ...(pinned ? document.querySelectorAll("[data-questions], [data-closing-mode]") : [])].map((part) => whenNear(part, start));');
    expect([...LOOP.matchAll(/from "([^"]+)"/g)].map((m) => m[1])).toEqual(["@/site/components/dot-bridge-geometry", "@/site/components/dot-passage", "@/site/components/problem-dots-geometry", "@/site/components/roadmap-geometry", "./stage"]);
    const files = (dir: string): string[] => readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? files(join(dir, n)) : /\.tsx?$/.test(n) && !/\.test\./.test(n) ? [join(dir, n)] : []));
    const users = files(SRC).filter((f) => existsSync(f) && /problem-dots|problem-motion/.test(readFileSync(f, "utf8"))).map((f) => relative(SRC, f).replaceAll("\\", "/"));
    expect(users.sort()).toEqual(["site/components/closing-geometry.ts", "site/components/dot-passage.ts", "site/components/problem-dots-geometry.ts", "site/components/problem-dots.tsx", "site/motion/closing-dots.ts", "site/motion/problem-dots-loop.ts", "site/motion/problem-motion.tsx", "site/pages/home.tsx"]);
  });

  it("is one canvas over the window, behind everything, that takes no clicks", () => {
    expect(rules).toMatch(/\.dot-layer \{\s*position: fixed;\s*inset: 0;\s*z-index: -1;\s*width: 100%;\s*height: 100%;\s*pointer-events: none;\s*\}/);
    expect(HOST).toContain('{pinned && <canvas ref={layer} aria-hidden="true" hidden={true} className="dot-layer" />}');
    expect(HOST.match(/<canvas/g)).toHaveLength(2);
    expect(TOPS).toEqual({ problem: PROBLEM_TOP, roadmap: ROADMAP_TOP });
  });

  // A stand-in browser: enough to run the real drawing code and see what it starts and stops. The page is
  // 1280x800: the climb's section ends at 1,000, the problem's pinned part runs from 1,300, the roadmap from 4,600.
  function browser() {
    const calls = { clear: 0, dots: 0 };
    let frames: ((t: number) => void)[] = [];
    const listeners = new Map<string, () => void>();
    const rect = (left: number, top: number, width: number, height: number) => ({ left, top, width, height, right: left + width, bottom: top + height });
    const makeCanvas = () => {
      const ctx = new Proxy({} as Record<string, unknown>, { get: (t, k) => (k === "clearRect" ? () => calls.clear++ : k === "drawImage" ? () => calls.dots++ : k in t ? t[k as string] : () => undefined) });
      return { getContext: () => ctx, getBoundingClientRect: () => rect(0, 0, 600, 480), hidden: true } as unknown as HTMLCanvasElement;
    };
    const node = (box: ReturnType<typeof rect>, inside: Record<string, unknown> = {}) => ({ getBoundingClientRect: () => box, offsetHeight: box.height, clientTop: 0, style: {} as Record<string, string>, querySelector: (s: string) => inside[s] ?? null, querySelectorAll: () => [] as unknown[] });
    const scene = node(rect(500, 300, 684, 646));
    const climb = node(rect(0, 0, 1280, 1000), { ".climb-stage": node(rect(40, 290, 1200, 710)), ".climb-scene": scene });
    const roadmap = node(rect(0, 4600, 1280, 9000), { ".roadmap-stage": node(rect(40, 4600, 1200, 720)), "[data-roadmap-object]": node(rect(76, 4674, 1128, 630)) });
    const root = Object.assign(node(rect(76, 1300, 1128, 3112), { ".problem-stage": node(rect(76, 1300, 1128, 712)), ".problem-items": node(rect(76, 1300, 1128, 712)) }), { parentElement: node(rect(76, 1100, 1128, 3312)) }) as unknown as HTMLElement;
    const page: Record<string, unknown> = { "[data-climb-mode]": climb, "[data-roadmap-mode]": roadmap };
    const doc = { hidden: false, documentElement: { clientWidth: 1280 }, createElement: makeCanvas, querySelector: (s: string) => page[s] ?? null, addEventListener: (t: string, fn: () => void) => listeners.set(t, fn), removeEventListener: (t: string) => listeners.delete(t) };
    vi.stubGlobal("window", { devicePixelRatio: 3, innerWidth: 1280, innerHeight: 800 });
    vi.stubGlobal("document", doc);
    vi.stubGlobal("getComputedStyle", () => ({ getPropertyValue: (n: string) => new RegExp(`${n}: ([^;]+);`).exec(css)![1] }));
    vi.stubGlobal("requestAnimationFrame", (fn: (t: number) => void) => frames.push(fn));
    vi.stubGlobal("cancelAnimationFrame", () => (frames = []));
    vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
    const run = (t: number) => {
      const now = frames;
      frames = [];
      now.forEach((f) => f(t));
    };
    const state: DotState = { ...START, active: false, onActive: null };
    return { canvas: makeCanvas(), root, page, scene, state, doc, calls, listeners, run, waiting: () => frames.length };
  }
  afterEach(() => vi.unstubAllGlobals());

  it("draws only between the climb's end and the roadmap's risen model, in a visible tab, at most 60 times a second", () => {
    const b = browser();
    const stop = startDotLayer(b.canvas, b.root, b.state)!;
    b.run(0);
    // Before its stretch of the page: not shown, no loop, and the climb's figure untouched.
    expect([b.canvas.hidden, b.waiting(), b.calls.dots, b.scene.style.opacity]).toEqual([true, 0, 0, ""]);
    expect([...b.listeners.keys()]).toEqual(["visibilitychange"]);

    Object.assign(b.state, { active: true, a: 0.06 });
    b.state.onActive!();
    expect([b.canvas.hidden, b.canvas.width, b.canvas.height, b.waiting()]).toEqual([false, 2560, 1600, 1]);
    b.run(1000);
    expect(b.calls.dots).toBeGreaterThan(2000);
    expect(Number(b.scene.style.opacity)).toBeCloseTo(0.5, 6);
    Object.assign(b.state, { a: 1, beat: 0.5 });
    const from = b.calls.clear;
    for (let i = 1; i <= 240; i++) b.run(1000 + (i * 1000) / 240);
    expect(b.calls.clear - from).toBeLessThanOrEqual(62);
    expect(b.calls.clear - from).toBeGreaterThan(45);
    expect(b.scene.style.opacity).toBe("0");
    b.doc.hidden = true;
    b.listeners.get("visibilitychange")!();
    expect(b.waiting()).toBe(0);
    b.doc.hidden = false;
    b.listeners.get("visibilitychange")!();
    expect(b.waiting()).toBe(1);

    // Past the model, and back above the climb's end in one jump: one last frame, then nothing.
    for (const [parts, opacity] of [[{ a: 1, beat: 3, b: 1, c: 1 }, "0"], [START, ""]] as const) {
      Object.assign(b.state, parts, { active: false });
      b.state.onActive!();
      const drawn = b.calls.dots;
      b.run(9000);
      expect([b.canvas.hidden, b.waiting(), b.calls.dots - drawn, b.scene.style.opacity]).toEqual([true, 0, 0, opacity]);
    }
    Object.assign(b.state, { active: true, a: 0.5 });
    b.state.onActive!();
    b.run(9900);
    stop();
    expect([b.waiting(), b.listeners.size, b.scene.style.opacity, b.state.onActive]).toEqual([0, 0, "", null]);
  });

  it("serves a second stretch of the page with the same canvas and frames, and past it leaves one last picture and stops", () => {
    const b = browser();
    const later = { state: { active: false, full: false, onActive: null as (() => void) | null }, measured: 0, drawn: 0, measure: () => void later.measured++, draw: () => void later.drawn++ };
    const stop = startDotLayer(b.canvas, b.root, { ...b.state, a: 1, beat: 3, b: 1, c: 1 }, later)!;
    b.run(0);
    expect([b.canvas.hidden, b.waiting(), later.drawn]).toEqual([true, 0, 0]);
    later.state.active = true;
    later.state.onActive!();
    for (let i = 0; i < 5; i++) b.run(1000 + i * 17);
    expect([b.canvas.hidden, b.waiting(), later.measured, later.drawn, b.calls.dots]).toEqual([false, 1, 1, 5, 0]);
    b.doc.hidden = true;
    b.listeners.get("visibilitychange")!();
    expect(b.waiting()).toBe(0);
    b.doc.hidden = false;
    Object.assign(later.state, { active: false, full: true });
    later.state.onActive!();
    b.run(2000);
    expect([b.canvas.hidden, b.waiting(), later.drawn]).toEqual([false, 0, 6]);
    later.state.full = false;
    later.state.onActive!();
    b.run(3000);
    expect([b.canvas.hidden, b.waiting(), later.drawn]).toEqual([true, 0, 6]);
    stop();
    expect(later.state.onActive).toBeNull();
  });

  it("leaves the climb as it is when there is nothing to hand over to", () => {
    const b = browser();
    delete b.page["[data-roadmap-mode]"];
    expect(startDotLayer(b.canvas, b.root, b.state)).toBeNull();
    expect([b.waiting(), b.listeners.size, b.scene.style.opacity]).toEqual([0, 0, undefined]);
  });

  it("draws each still picture once, with no loop and no listener", () => {
    const b = browser();
    [0, 1, 2].forEach((beat) => drawProblemStill(b.canvas, beat));
    expect([b.calls.clear, b.waiting(), b.listeners.size]).toEqual([3, 0, 0]);
    expect(dots.STILLS).toEqual([0.5, 1.5, 3]);
  });
});

it("the dots' layer is switched by its trigger's progress, never by isActive, which a refresh can leave behind", () => {
  expect(MOTION.replace(/\/\/.*/g, "")).not.toContain("isActive");
  expect(MOTION).toMatch(/const tell = \(self: \{ progress: number \}\) => \{\s*state\.active = self\.progress > 0 && self\.progress < 1;\s*state\.onActive\?\.\(\);/);
  expect(MOTION).toContain("onToggle: tell, onRefresh: tell");
});
