import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ACCENT_STEP, CLIMB_FACES } from "./climb";
import { BALL_RADIUS, topCentre } from "./climb-geometry";
import * as bridge from "./dot-bridge-geometry";
import * as passage from "./dot-passage";
import { BEATS } from "./problem-dots-geometry";
import * as roadmap from "./roadmap-geometry";

const css = readFileSync(join(__dirname, "..", "..", "index.css"), "utf8").replace(/\r\n/g, "\n");
/** The climb's scene and the roadmap's unit at 1024x700, 1280x800 and 1900x910. */
const SCENES = [508, 684, 900];
const UNITS = [0.952, 1.128, 1.128];
const INSET = 1.9;
const STAGGERS = [0, 0.13, 0.37, 0.5, 0.82, 1];

describe("the dots on the climb's staircase", () => {
  it("puts every dot inside a visible face of the final pose, the same every time, on every step and the ball", () => {
    for (const width of SCENES)
      for (const count of [2400, 1200]) {
        const faces = bridge.climbFaces(width);
        const dots = bridge.spread(faces, count, INSET);
        expect(faces).toHaveLength(9 * 3 + 1);
        for (const f of faces) expect(bridge.area2(f.shape), "faces the viewer").toBeGreaterThan(0);
        expect(dots.places).toHaveLength(count * 2);
        for (let i = 0; i < count; i++) expect(bridge.depthIn({ x: dots.places[i * 2]!, y: dots.places[i * 2 + 1]! }, faces[dots.face[i]!]!.shape)).toBeGreaterThan(INSET - 0.01);
        expect(new Set(dots.face).size).toBe(faces.length);
        expect(bridge.spread(faces, count, INSET)).toEqual(dots);
      }
  });

  it("sees the staircase as the CSS does: its perspective, its final view, and the ball on step 9", () => {
    expect(css).toMatch(new RegExp(`\\.climb-scene \\{[^}]*perspective: ${bridge.CLIMB_PERSPECTIVE}px;`));
    // The CSS transforms done by hand: rotateY(45deg), then rotateX(-35.26deg), then the perspective.
    const [p, w] = [{ x: 200, y: -80, z: 56 }, 684];
    const [r, e, u] = [Math.PI / 4, (-35.26 * Math.PI) / 180, w / 720];
    const [x, z] = [p.x * Math.cos(r) + p.z * Math.sin(r), -p.x * Math.sin(r) + p.z * Math.cos(r)];
    const [y, depth] = [p.y * Math.cos(e) - z * Math.sin(e), p.y * Math.sin(e) + z * Math.cos(e)];
    const k = 1600 / (1600 - depth * u);
    const seen = bridge.climbPoint(p, w);
    expect(seen.x).toBeCloseTo(x * u * k, 6);
    expect(seen.y).toBeCloseTo(y * u * k, 6);
    // Measured in the browser at 1280x800: the ball's middle is 166.6 right of the scene's middle and 216.3 above it.
    const top = topCentre(9);
    const ball = bridge.climbPoint({ ...top, y: top.y - BALL_RADIUS }, 684);
    expect(Math.abs(ball.x - 166.6)).toBeLessThan(0.5);
    expect(Math.abs(ball.y + 216.3)).toBeLessThan(0.5);
  });

  it("starts in the colours of the faces: the climb's own tokens", () => {
    const c = bridge.FACE_COLOURS;
    expect([c.top.token, c.left.token, c.front.token, c.edge.token, c.ball.token, c.limeTop.token]).toEqual([CLIMB_FACES.top, CLIMB_FACES.left, CLIMB_FACES.front, CLIMB_FACES.edge, CLIMB_FACES.ball, CLIMB_FACES.accent]);
    expect(bridge.LIME_STEP).toBe(ACCENT_STEP);
    for (const { token, over } of Object.values(c)) for (const name of [token, over]) expect(css).toContain(`--color-${name}:`);
    const faces = bridge.climbFaces(684);
    const dots = bridge.spread(faces, 2400, INSET);
    dots.colour.forEach((colour, i) => {
      const name = bridge.COLOUR_NAMES[colour]!;
      if (name !== "edge") expect(name.startsWith(faces[dots.face[i]!]!.colour)).toBe(true);
    });
  });
});

describe("the dots on the roadmap's cells", () => {
  it("stand exactly where the seven cells do in the roadmap's first pose, from its own numbers", () => {
    const pose = roadmap.POSES[0]!;
    expect(roadmap.cameraAt(0)).toEqual(pose);
    // Still that pose when the last solid cell has risen and the last dots have gone.
    expect(roadmap.cameraAt(passage.MODEL_UNITS)).toEqual(pose);
    for (const u of UNITS) {
      const faces = bridge.roadmapFaces(u);
      const tops = faces.filter((f) => f.shape.length === 6);
      expect(tops).toHaveLength(7);
      expect(tops.map((f) => f.slot)).toEqual([0, ...roadmap.DIMENSIONS.map(roadmap.slotOf)]);
      tops.forEach((top, i) => {
        const r = i ? roadmap.CELL_R : roadmap.CELL_SCALE * roadmap.R;
        roadmap.hexCorners(r).forEach((c, k) => {
          const want = roadmap.project({ x: roadmap.CELLS[i]!.x + c.x, y: roadmap.CELLS[i]!.y + c.y, z: roadmap.SLAB }, pose);
          expect(top.shape[k]!.x).toBeCloseTo(want.x * u, 9);
          expect(top.shape[k]!.y).toBeCloseTo(want.y * u, 9);
        });
      });
      const dots = bridge.spread(faces, 2400, INSET);
      expect(dots.places).toHaveLength(4800);
      for (let i = 0; i < 2400; i++) expect(bridge.depthIn({ x: dots.places[i * 2]!, y: dots.places[i * 2 + 1]! }, faces[dots.face[i]!]!.shape)).toBeGreaterThan(-1e-3);
      // The outline: a dot in every outer corner, so its edge is the model's, within a pixel.
      const [xs, ys] = [0, 1].map((k) => Array.from({ length: 2400 }, (_, i) => dots.places[i * 2 + k]!));
      const all = faces.flatMap((f) => f.shape);
      for (const [mine, theirs] of [[xs!, all.map((p) => p.x)], [ys!, all.map((p) => p.y)]] as const) {
        expect(Math.abs(Math.min(...mine) - INSET - Math.min(...theirs))).toBeLessThan(1);
        expect(Math.abs(Math.max(...mine) + INSET - Math.max(...theirs))).toBeLessThan(1);
      }
    }
  });

  it("gives each cell's place to the solid one as it rises: the dots swell, then fade, in the model's own order", () => {
    for (let slot = 0; slot < 7; slot++) {
      const c = (units: number) => (roadmap.revealAt(slot) + units) / passage.MODEL_UNITS;
      expect(passage.fadeAt(c(0), slot)).toBe(0);
      expect(passage.fadeAt(c(0.31), slot)).toBe(1);
      expect(passage.fillAt(c(0.15), slot)).toBeCloseTo(1, 9);
      expect(passage.fadeAt(1, slot)).toBe(1);
      if (slot) expect(passage.fillAt(0, slot)).toBe(0);
    }
    expect(passage.MODEL_READY).toBeLessThan(passage.MODEL_UNITS);
    expect(passage.MODEL_UNITS).toBeLessThan(roadmap.stepStart(2) - roadmap.CAMERA.lead);
    expect(passage.MODEL_SHARE).toBe(passage.MODEL_UNITS / roadmap.TOTAL);
  });
});

describe("the dots' passage (dot-passage.ts)", () => {
  it("plays its phases in order: swap, colour and loosening, gathering, the three beats, scattering, settling, a hold", () => {
    const { SWAP, COLOUR, LEAVE, GATHER, SCATTER, SETTLE, endOf } = passage;
    expect(passage.BEATS).toBe(BEATS);
    expect(SWAP.dots).toBeLessThan(SWAP.to);
    // The solid staircase has gone before any dot leaves it or changes colour.
    for (const w of [COLOUR, LEAVE]) expect(w.from).toBeGreaterThan(SWAP.to);
    expect(GATHER.from).toBeGreaterThan(LEAVE.from);
    expect(endOf(LEAVE)).toBeLessThan(endOf(GATHER));
    expect(endOf(COLOUR)).toBeLessThan(endOf(GATHER));
    expect(endOf(GATHER)).toBeLessThan(1);
    expect(SETTLE.from).toBeGreaterThan(SCATTER.from);
    expect(endOf(SCATTER)).toBeLessThan(endOf(SETTLE));
    // The roadmap's pose is held for the last fifth of the way to its pin.
    expect(endOf(SETTLE)).toBeLessThanOrEqual(0.8 + 1e-9);
    for (const w of [COLOUR, LEAVE, GATHER, SCATTER, SETTLE])
      for (const s of STAGGERS) expect([passage.through(w, w.from, s), passage.through(w, endOf(w), s)]).toEqual([0, 1]);
  });

  it("changes each dot's colour, and moves it, only forwards, and one dot after another", () => {
    for (const w of [passage.COLOUR, passage.LEAVE, passage.GATHER, passage.SCATTER, passage.SETTLE]) {
      for (const s of STAGGERS) {
        let last = 0;
        for (let at = 0; at <= 1.0001; at += 0.005) {
          const now = passage.through(w, at, s);
          expect(now).toBeGreaterThanOrEqual(last);
          last = now;
        }
        expect(last).toBe(1);
      }
      const middle = STAGGERS.map((s) => passage.through(w, w.from + (w.stagger + w.each) / 2, s));
      expect(middle).toEqual([...middle].sort((p, q) => q - p));
      expect(new Set(middle).size).toBe(STAGGERS.length);
    }
  });

  it("is hidden before the climb's pin ends and once the roadmap's model has taken over", () => {
    const at = (parts: Partial<passage.Passage>) => passage.inRange({ ...passage.START, ...parts });
    expect([at({}), at({ a: 1, beat: 3, b: 1, c: 1 })]).toEqual([false, false]);
    for (const parts of [{ a: 0.01 }, { a: 1 }, { a: 1, beat: 1.5 }, { a: 1, beat: 3, b: 0.5 }, { a: 1, beat: 3, b: 1, c: 0.99 }]) expect(at(parts)).toBe(true);
  });
});
