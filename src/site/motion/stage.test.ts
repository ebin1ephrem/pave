import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { FIELD_COUNT, FIELD_COUNT_SMALL, makeField } from "@/site/components/closing-geometry";
import { roadmapFaces } from "@/site/components/dot-bridge-geometry";
import { COUNT as HERO_COUNT, CROSS_S, MARGIN } from "@/site/components/hero-field-geometry";
import { COUNT, portraitPlace } from "@/site/components/problem-dots-geometry";
import { FADE, PART_FADE, PORTRAIT_BOX, PORTRAIT_POSES, PORTRAIT_PROFILE, POSES, STEP, STORY, chartBox, partAt, stepStart } from "@/site/components/roadmap-geometry";
import { FLOOR, MAX_DPR, MAX_PIXELS, STAGE_TOP, TEXT_ROOM, pixelRatio, sceneHeight, showStart, stageFor } from "./stage";

const read = (...p: string[]) => readFileSync(join(__dirname, "..", "..", ...p), "utf8").replace(/\r\n/g, "\n");
const css = read("site", "home-touch.css").replace(/\/\*[\s\S]*?\*\//g, "");
const base = read("index.css");

describe("how the pinned sections stand in a window (stage.ts)", () => {
  it("leaves a mouse and a wide window exactly as they were: ScrollTrigger's pin, side by side, the window's own height", () => {
    for (const [width, height] of [[1024, 700], [1280, 800], [1900, 910]] as const)
      expect(stageFor({ width, height, touch: false })).toEqual({ fits: true, layout: "side", held: "gsap", touch: false, height: null, full: null });
  });

  it("holds the stage by CSS on touch and in every narrower or shorter window", () => {
    for (const [width, height] of [[390, 844], [375, 667], [360, 740], [412, 915], [820, 1180], [1023, 900], [1280, 699]] as const)
      for (const touch of [true, false]) expect(stageFor({ width, height, touch }), `${width}x${height}`).toMatchObject({ fits: true, layout: "portrait", held: "sticky" });
    // A tablet on its side has room for the desktop's layout.
    expect(stageFor({ width: 1180, height: 820, touch: true })).toMatchObject({ fits: true, layout: "side", held: "sticky" });
  });

  it("falls back to the still versions only under 320 x 480", () => {
    expect(FLOOR).toEqual({ width: 320, height: 480 });
    for (const [width, height, fits] of [[320, 480, true], [319, 900, false], [900, 479, false], [844, 390, false]] as const) expect(stageFor({ width, height, touch: true }).fits).toBe(fits);
  });

  it("keeps two heights on touch: the small viewport's for the stages, the large one's for the fixed canvas", () => {
    expect(stageFor({ width: 390, height: 664, full: 745, touch: true })).toMatchObject({ height: 664, full: 745 });
    expect(stageFor({ width: 390, height: 664, full: 600, touch: true }).full).toBe(664);
  });

  it("caps a canvas at twice the window's pixels, and on touch at four million", () => {
    expect(pixelRatio(1900, 910, false, 3)).toBe(MAX_DPR);
    expect(pixelRatio(390, 844, true, 3)).toBe(2);
    expect(pixelRatio(390, 844, true, 1)).toBe(1);
    for (const [w, h] of [[1024, 1366], [1180, 820], [820, 1180]] as const) expect(w * h * pixelRatio(w, h, true, 3) ** 2).toBeLessThanOrEqual(MAX_PIXELS + 1);
  });

  it("shows a story's first frame before its stage is held by CSS, and only then", () => {
    const render = vi.fn();
    const story = () => ({ duration: () => 9, render });
    showStart("gsap", story)({ progress: 0 });
    showStart("sticky", story)({ progress: 0.2 });
    expect(render).not.toHaveBeenCalled();
    showStart("sticky", story)({ progress: 0 });
    expect(render.mock.calls.map((c) => c[0])).toEqual([9, 0]);
  });
});

describe("the portrait stages", () => {
  it("give the scene 55 percent of the stage, less on a short one, and the text room below", () => {
    expect(sceneHeight(800)).toBeCloseTo(440, 6);
    for (let stage = FLOOR.height - STAGE_TOP; stage < 1100; stage += 20) {
      const scene = sceneHeight(stage);
      expect(scene / stage).toBeGreaterThanOrEqual(0.44 - 1e-9);
      expect(scene / stage).toBeLessThanOrEqual(0.55 + 1e-9);
      if (stage >= TEXT_ROOM / 0.56) expect(stage - scene).toBeGreaterThanOrEqual(TEXT_ROOM - 1e-9);
    }
    expect(css).toContain(`--scene: max(0.44 * var(--stage), min(0.55 * var(--stage), var(--stage) - ${TEXT_ROOM}px));`);
    expect(css).toContain(`--stage-top: ${STAGE_TOP}px;`);
  });

  it("stand at least 12px clear of the floating header", () => {
    const foot = Number(read("site", "components", "site-layout.tsx").match(/className="site-header sticky top-0 z-40 h-(\d+)"/)![1]) * 4 + Number(base.match(/--site-float-offset: (\d+)px;/)![1]);
    expect(STAGE_TOP - foot).toBeGreaterThanOrEqual(12);
  });

  it("keep every problem shape inside the scene's room", () => {
    for (const [w, h] of [[320, 480], [360, 740], [390, 844], [820, 1180]] as const) {
      const room = sceneHeight(h - STAGE_TOP);
      for (let p = 0; p <= 3; p += 0.25) {
        const { unit, x, y } = portraitPlace(p, w, room);
        expect(unit).toBeGreaterThan(0);
        expect([x, y]).toEqual([w / 2, room / 2]);
      }
    }
  });

  it("see the roadmap's model as a desktop does: only its place in the box changes", () => {
    expect(PORTRAIT_POSES).toHaveLength(POSES.length);
    PORTRAIT_POSES.forEach((pose, i) => expect({ ...pose, x: 0, y: 0 }).toEqual({ ...POSES[i]!, x: 0, y: 0 }));
    // The first pose's cells, which the problem's dots turn into, are inside the box.
    for (const face of roadmapFaces(1, PORTRAIT_POSES[0]!).flat(3) as unknown[]) {
      const p = face as { x?: number; y?: number };
      if (typeof p.x !== "number" || typeof p.y !== "number") continue;
      expect(Math.abs(p.x)).toBeLessThanOrEqual(PORTRAIT_BOX.width / 2);
      expect(Math.abs(p.y)).toBeLessThanOrEqual(PORTRAIT_BOX.height / 2);
    }
    // The chart lies on the flattened base: the numbers in home-touch.css.
    const box = chartBox(PORTRAIT_PROFILE);
    expect(box.x).toBe(0);
    expect(css).toContain(`width: calc(${box.size.toFixed(1)} * var(--u));`);
    expect(css).toContain(`${(box.size / 2).toFixed(1)} * var(--u)`);
  });

  it("redraw the hero 30 times a second on touch, a move of under a pixel each time on a phone", () => {
    expect(read("site", "motion", "hero-flow.ts")).toContain("const pace = currentStage().touch ? TOUCH_FRAME_MS : FRAME_MS;");
    expect(((430 + 2 * MARGIN) * (0.85 + 0.3)) / CROSS_S / 30).toBeLessThan(0.75);
  });

  it("show the closing block's three parts one after another, all within the block", () => {
    const [a, b, c] = [0, 1, 2].map(partAt) as [number, number, number];
    expect(a).toBeCloseTo(stepStart(STORY) + FADE.in, 6);
    expect(b - a).toBeCloseTo(c - b, 6);
    expect(b - a).toBeGreaterThan(4 * PART_FADE);
    expect(c + PART_FADE).toBeLessThan(stepStart(STORY) + STEP);
  });

  it("draw about 60 percent of the desktop's dots", () => {
    for (const { wide, small } of [COUNT, HERO_COUNT, { wide: FIELD_COUNT, small: FIELD_COUNT_SMALL }]) expect(small / wide).toBeCloseTo(0.6, 2);
    expect(makeField(undefined, FIELD_COUNT_SMALL).count).toBe(FIELD_COUNT_SMALL);
  });
});

describe("home-touch.css", () => {
  const selectors: string[] = [];
  let from = 0;
  for (let i = 0; i < css.length; i++) {
    if (css[i] === "{") {
      const s = css.slice(from, i).trim();
      if (!s.startsWith("@")) selectors.push(s);
      from = i + 1;
    } else if (css[i] === "}" || css[i] === ";") from = i + 1;
  }

  it("reaches no desktop window: every rule needs CSS-held or portrait stages, but the pressed cell, which needs touch", () => {
    expect(selectors.length).toBeGreaterThan(60);
    const free = selectors.filter((s) => !/^(html:has\()?\.site\[data-(hold="sticky"|stage="portrait")\]/.test(s));
    expect(free).toEqual([".cohort-cell:active .pill", ".cohort-cell:active .cohort-arrow"]);
    expect(css).toMatch(/@media not \(\(hover: hover\) and \(pointer: fine\)\) \{\s*\.cohort-cell:active \.pill/);
    expect(base).toContain('@import "./site/home-touch.css";');
  });

  it("holds each stage as long as on a desktop (the grid longer in portrait), and never by plain vh", () => {
    for (const [name, screens] of [["climb", "calc(4 * var(--screen))"], ["problem", "calc(3 * var(--screen))"], ["roadmap", "calc(12 * var(--screen))"], ["grid", "var(--screen)"], ["closing", "calc(1.6 * var(--screen))"]])
      expect(css).toContain(`.site[data-hold="sticky"] [data-${name}-reserve] {\n  height: ${screens};`);
    expect(css).toContain('.site[data-stage="portrait"] [data-grid-reserve] {\n  height: calc(1.7 * var(--screen));');
    expect(css).not.toMatch(/\d(l|d)?vh\b/);
    expect(css).toContain("--screen: var(--screen-h, 100svh);");
  });

  it("never clips a held stage's ancestors, and never writes text under 12px", () => {
    for (const m of css.matchAll(/font-size: (\d+(?:\.\d+)?)px/g)) expect(Number(m[1])).toBeGreaterThanOrEqual(m[1] === "11" ? 11 : 12);
    const clipping = css.split("}").filter((r) => /overflow: (hidden|clip|auto|scroll)/.test(r)).map((r) => r.split("{")[0]!.trim());
    expect(clipping).toEqual(['.site[data-hold="sticky"][data-stage="side"] [data-grid-mode="pin"] .cohort-stage-word', '.site[data-stage="portrait"] [data-grid-mode="pin"] .cohort-stage-word']);
  });
});
