import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { drawShapes } from "@/site/motion/shape-dots";
import Who from "@/site/pages/who";
import { PINNED } from "@/site/scroll-restore";
import { keepsTheRules, reachedFrom, read, sceneCss } from "../../../scripts/test-kit/scenes";
import { COUNT, SHAPES, TRAVEL, WAY, dotAt, greyCount, shapeDotCount, shapeOf } from "./shape-dots-geometry";

const page = renderToStaticMarkup(createElement(MemoryRouter, null, createElement(Who)));
const scene = page.slice(page.indexOf('<div class="shapes"'), page.indexOf('id="founders"'));
const css = sceneCss("Shapes");
const [motion, drawing] = [read("site", "motion", "shapes-motion.tsx"), read("site", "motion", "shape-dots.ts")];
const SIDES = [1, -1, 1, -1];

describe("The shapes of the audiences (Who it's for)", () => {
  it("has the four audiences in the page's order, each with its shape; Founders stay without one", () => {
    expect(SHAPES).toEqual(["incubators", "accelerators", "universities", "government"]);
    expect([...scene.matchAll(/<article id="(\w+)"/g)].map((m) => m[1])).toEqual([...SHAPES]);
    expect(page.slice(page.indexOf('id="founders"'))).not.toContain("<canvas");
    for (const words of ["The problem", "With PAVE"]) expect(scene.split(words)).toHaveLength(5);
  });

  it("has 600 dots, 360 on phones and touch, one third of them grey, the same every time", () => {
    expect([shapeDotCount(1280, false), shapeDotCount(767, false), shapeDotCount(1280, true)]).toEqual([600, 360, 360]);
    expect([greyCount(600), greyCount(360)]).toEqual([200, 120]);
    for (const count of Object.values(COUNT)) {
      for (const i of SHAPES.keys()) {
        const { dots, gap } = shapeOf(i, count);
        expect(dots).toHaveLength(count);
        for (const p of dots) expect(Math.max(Math.abs(p.x), Math.abs(p.y))).toBeLessThanOrEqual(0.5);
        // No two on one another.
        expect(new Set(dots.map((p) => `${p.x.toFixed(4)},${p.y.toFixed(4)}`)).size).toBe(count);
        expect(gap).toBeGreaterThan(0.01);
      }
    }
  });

  it("draws what each object is: a bulb wide above its screw, a board wide above its crown, a hall with gaps between columns", () => {
    const width = (i: number, from: number, to: number) => {
      const { dots } = shapeOf(i, 600);
      const [top, foot] = [Math.min(...dots.map((p) => p.y)), Math.max(...dots.map((p) => p.y))];
      const xs = dots.filter((p) => p.y >= top + (foot - top) * from && p.y <= top + (foot - top) * to).map((p) => p.x);
      return Math.max(...xs) - Math.min(...xs);
    };
    expect(width(1, 0.2, 0.5)).toBeGreaterThan(2 * width(1, 0.9, 1));
    // The tassel hangs beside the crown, so the crown is measured by the grey dots.
    const cap = shapeOf(2, 600).dots;
    const span = (list: { x: number }[]) => Math.max(...list.map((p) => p.x)) - Math.min(...list.map((p) => p.x));
    expect(span(cap.slice(200))).toBeGreaterThan(0.95);
    expect(cap.slice(0, 200).filter((p) => Math.abs(p.x) < 0.3).length).toBeGreaterThan(170);
    const hall = shapeOf(3, 600).dots;
    const middle = hall.filter((p) => p.y > -0.12 && p.y < 0).length;
    const roof = hall.filter((p) => p.y > -0.32 && p.y < -0.2).length;
    expect(middle).toBeLessThan(roof);
  });

  it("stands exactly in each shape at its text and travels only between two, each dot on its own time", () => {
    for (const i of [0, 1, 2, 3]) {
      const { dots } = shapeOf(i, 360);
      for (const d of [0, 17, 200, 359]) {
        const at = dotAt(d, i, 360, SIDES);
        expect(at.x).toBeCloseTo(dots[d]!.x, 9);
        expect(at.y).toBeCloseTo(dots[d]!.y, 9);
        expect(at.side).toBe(SIDES[i]);
      }
    }
    expect(TRAVEL.from).toBeGreaterThan(0.2);
    expect(TRAVEL.to).toBeLessThan(0.8);
    expect(WAY.stagger).toBeLessThan(0.5);
  });

  it("has a still picture beside each text without motion, and one held canvas with it; all hidden from assistive technology", () => {
    expect(scene).toContain('data-shapes-mode="still"');
    expect([...scene.matchAll(/<canvas aria-hidden="true" class="shapes-still" data-shape-still="(\d)"/g)].map((m) => m[1])).toEqual(["0", "1", "2", "3"]);
    expect(read("site", "components", "audience-shapes.tsx")).toMatch(/<div aria-hidden="true" className="shapes-stage"[^>]*>\s*<canvas/);
    expect(css).toMatch(/\[data-shapes-mode="pin"\] \.shapes-stage \{\s*position: sticky;/);
    expect(PINNED).toContain('[data-shapes-mode="pin"]');
  });

  it("never moves by itself: no loop, no listener, drawn only when the page's scroll moves it or its size changes", () => {
    for (const text of [motion, drawing]) expect(text).not.toMatch(/requestAnimationFrame|addEventListener|repeat|yoyo|onUpdate|wobble/);
    let paints = 0;
    const ctx = new Proxy({} as Record<string, unknown>, { get: (t, k) => (k === "clearRect" ? () => paints++ : k in t ? t[k as string] : () => undefined), set: (t, k, v) => ((t[k as string] = v), true) });
    vi.stubGlobal("window", { devicePixelRatio: 2, innerWidth: 1280 });
    vi.stubGlobal("document", { documentElement: {} });
    vi.stubGlobal("getComputedStyle", () => ({ getPropertyValue: () => "" }));
    vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
    const canvas = { getContext: () => ctx, getBoundingClientRect: () => ({ width: 1200, height: 700 }) } as unknown as HTMLCanvasElement;
    const shape = drawShapes(canvas, 0, "side")!;
    expect(paints).toBe(1);
    shape.at = 0;
    expect(paints).toBe(1);
    shape.at = 0.5;
    expect([paints, shape.at]).toEqual([2, 0.5]);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("fetches its drawing apart from the page", () => {
    const reached = reachedFrom("site/pages/who.tsx");
    expect(reached).toContain("site/motion/shapes-motion.tsx");
    for (const f of ["site/motion/shape-dots.ts", "site/motion/gsap-bundle.ts"]) expect(reached).not.toContain(f);
  });

  it("keeps the scenes' rules", () => keepsTheRules(["site/components/audience-shapes.tsx", "site/components/shape-dots-geometry.ts", "site/motion/shapes-motion.tsx", "site/motion/shape-dots.ts"], css));
});
