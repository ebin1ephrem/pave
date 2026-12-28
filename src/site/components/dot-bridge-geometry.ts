/**
 * Where the dots stand when they take over from the climb and hand over to the roadmap: dots spread over the
 * visible faces of the climb's staircase in its final pose, and over the roadmap's cells in its first pose.
 * All from the two sections' own numbers (climb-geometry.ts, roadmap-geometry.ts). No DOM.
 *
 * Places are px on the screen from the middle of the figure's own box, so they sit exactly on the solid one.
 */
import { BALL_RADIUS, CLIMB_VIEWS, HEIGHT, SPAN, STEPS, UNITS, topCentre, type Point3 } from "./climb-geometry";
import { CELLS, CELL_R, CELL_SCALE, POSES, R, SLAB, hexCorners, project, slotOf, type Camera, type Point } from "./roadmap-geometry";

const rad = (d: number) => (d * Math.PI) / 180;

/** The climb's perspective, in px (.climb-scene in src/index.css). */
export const CLIMB_PERSPECTIVE = 1600;
/** The column in the accent colour, as ACCENT_STEP in climb.tsx (which this must not load; tested to match). */
export const LIME_STEP = 4;

/** The faces' colours: a theme token with a share of another over it (the middle of the face's own shade). */
export const FACE_COLOURS = {
  top: { token: "canvas", over: "subtle", share: 0.35 },
  left: { token: "subtle", over: "line", share: 0.35 },
  front: { token: "line", over: "line-strong", share: 0 },
  frontMid: { token: "line", over: "line-strong", share: 0.5 },
  frontLow: { token: "line", over: "line-strong", share: 1 },
  limeTop: { token: "accent", over: "ink", share: 0.04 },
  limeLeft: { token: "accent", over: "ink", share: 0.12 },
  limeFront: { token: "accent", over: "ink", share: 0.18 },
  edge: { token: "line-strong", over: "line-strong", share: 0 },
  ball: { token: "ink", over: "ink", share: 0 },
} as const;
export type FaceColour = keyof typeof FACE_COLOURS;
export const COLOUR_NAMES = Object.keys(FACE_COLOURS) as FaceColour[];

/** A face as seen on the screen. `slot` is the roadmap cell it belongs to, in the order they rise. */
export interface Face {
  shape: Point[];
  colour: FaceColour;
  slot: number;
  /** Counts for this many times its area. */
  weight?: number;
}

/** A point of the staircase in the climb's final view, for a scene this wide (px). */
export function climbPoint(p: Point3, width: number): Point & { scale: number } {
  const u = width / 720;
  const { azimuth, elevation } = CLIMB_VIEWS.final;
  const [c, s, ce, se] = [Math.cos(rad(azimuth)), Math.sin(rad(azimuth)), Math.cos(rad(elevation)), Math.sin(rad(elevation))];
  const x = p.x * c + p.z * s;
  const z = -p.x * s + p.z * c;
  const scale = CLIMB_PERSPECTIVE / (CLIMB_PERSPECTIVE - (z * ce - p.y * se) * u);
  return { x: x * u * scale, y: (p.y * ce + z * se) * u * scale, scale };
}

/** What shows of the staircase: every top, every front, and of each left side the rise above the last step
 *  (the rest stands against its neighbour). And the ball, on the last step. */
export function climbFaces(width: number): Face[] {
  const half = UNITS.depth / 2;
  const at = (x: number, y: number, z: number) => climbPoint({ x, y, z }, width);
  const faces: Face[] = STEPS.flatMap((step) => {
    const x0 = (step - 1) * UNITS.run - SPAN / 2;
    const x1 = x0 + UNITS.run;
    const top = HEIGHT / 2 - step * UNITS.rise;
    const lime = step === LIME_STEP;
    return [
      { shape: [at(x0, top, -half), at(x1, top, -half), at(x1, top, half), at(x0, top, half)], colour: lime ? "limeTop" : "top", slot: 0 },
      { shape: [at(x0, top, half), at(x1, top, half), at(x1, HEIGHT / 2, half), at(x0, HEIGHT / 2, half)], colour: lime ? "limeFront" : "front", slot: 0 },
      { shape: [at(x0, top, -half), at(x0, top, half), at(x0, top + UNITS.rise, half), at(x0, top + UNITS.rise, -half)], colour: lime ? "limeLeft" : "left", slot: 0 },
    ] satisfies Face[];
  });
  const last = topCentre(STEPS.length);
  const ball = climbPoint({ ...last, y: last.y - BALL_RADIUS }, width);
  const r = (BALL_RADIUS * ball.scale * width) / 720;
  faces.push({ shape: Array.from({ length: 12 }, (_, i) => ({ x: ball.x + r * Math.cos(rad(30 * i)), y: ball.y + r * Math.sin(rad(30 * i)) })), colour: "ball", slot: 0, weight: 8 });
  return faces;
}

/** Twice the signed area: over 0 for a face turned to the viewer (clockwise on the screen). */
export const area2 = (shape: readonly Point[]) => shape.reduce((sum, p, i) => sum + p.x * shape[(i + 1) % shape.length]!.y - shape[(i + 1) % shape.length]!.x * p.y, 0);

/** The roadmap's seven cells where they stand once risen, in its first pose; `u` is its px per unit. */
export function roadmapFaces(u: number, pose: Camera = POSES[0]!): Face[] {
  const see = (x: number, y: number, z: number): Point => {
    const s = project({ x, y, z }, pose);
    return { x: s.x * u, y: s.y * u };
  };
  return CELLS.flatMap((cell, i) => {
    const corners = hexCorners(i ? CELL_R : CELL_SCALE * R).map((p) => ({ x: cell.x + p.x, y: cell.y + p.y }));
    const slot = i ? slotOf(i - 1) : 0;
    const top: Face = { shape: corners.map((p) => see(p.x, p.y, SLAB)), colour: "top", slot };
    // Side k runs from corner k + 2 to corner k + 1, as it is seen from outside.
    const sides = [0, 1, 2, 3, 4, 5].map((k): Face => {
      const [l, r] = [corners[(k + 2) % 6]!, corners[(k + 1) % 6]!];
      return { shape: [see(l.x, l.y, SLAB), see(r.x, r.y, SLAB), see(r.x, r.y, 0), see(l.x, l.y, 0)], colour: "left", slot };
    });
    return [top, ...sides.filter((f) => area2(f.shape) > 0)];
  });
}

/** How far inside a convex face a point is (px; under 0 outside). */
export const depthIn = (p: Point, shape: readonly Point[]) =>
  Math.min(
    ...shape.map((a, i) => {
      const b = shape[(i + 1) % shape.length]!;
      return ((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)) / Math.hypot(b.x - a.x, b.y - a.y);
    }),
  );

/** The face drawn in by `by` px on every side, so that dots on its edge do not stick out; less where the
 *  face is too thin for that (a side seen almost edge on). */
export function insetShape(shape: readonly Point[], by: number): Point[] {
  const n = shape.length;
  const lines = shape.map((a, i) => {
    const b = shape[(i + 1) % n]!;
    const far = Math.hypot(b.x - a.x, b.y - a.y);
    const d = { x: (b.x - a.x) / far, y: (b.y - a.y) / far };
    return { x: a.x - d.y * by, y: a.y + d.x * by, d };
  });
  const inner = lines.map((l, i) => {
    const m = lines[(i + n - 1) % n]!;
    const cross = m.d.x * l.d.y - m.d.y * l.d.x;
    const k = ((l.x - m.x) * l.d.y - (l.y - m.y) * l.d.x) / cross;
    return { x: m.x + m.d.x * k, y: m.y + m.d.y * k };
  });
  return by < 0.01 || inner.every((p) => depthIn(p, shape) > by - 1e-6) ? inner : insetShape(shape, by / 2);
}

export interface Spread {
  /** Two numbers per dot (px). */
  places: Float32Array;
  /** The face each dot is on. */
  face: Uint8Array;
  /** Its colour, as a place in COLOUR_NAMES. */
  colour: Uint8Array;
}
/** The share of the dots that draw the faces' edges; the rest fill them. */
export const EDGE_SHARE = 0.34;

/** Exactly `count` dots, evenly over the faces, the same every time. A dot that would lie on another cell's
 *  top (a side hidden behind it) is left out. */
export function spread(faces: readonly Face[], count: number, inset: number): Spread {
  const shapes = faces.map((f) => insetShape(f.shape, inset));
  const triangles = shapes.flatMap((s, face) => s.slice(2).map((c, i) => ({ face, a: s[0]!, b: s[i + 1]!, c, size: Math.abs(area2([s[0]!, s[i + 1]!, c])) * (faces[face]!.weight ?? 1) })));
  const edges = shapes.flatMap((s, face) => s.map((a, i) => ({ face, a, b: s[(i + 1) % s.length]!, size: Math.hypot(s[(i + 1) % s.length]!.x - a.x, s[(i + 1) % s.length]!.y - a.y) })));
  const hidden = (p: Point, face: number) => faces.some((f, i) => i !== face && f.slot !== faces[face]!.slot && f.shape.length === 6 && depthIn(p, f.shape) > 0);
  type Dot = Point & { face: number; edge: boolean };
  const make = (total: number): Dot[] => {
    const out: Dot[] = [];
    // The edges first, each from its own corner, so that every corner has a dot.
    const around = edges.reduce((sum, e) => sum + e.size, 0);
    for (const { face, a, b, size } of edges) {
      const n = Math.max(1, Math.round((size / around) * total * EDGE_SHARE));
      for (let i = 0; i < n; i++) out.push({ x: a.x + ((b.x - a.x) * i) / n, y: a.y + ((b.y - a.y) * i) / n, face, edge: true });
    }
    // Then the insides, by area.
    const whole = triangles.reduce((sum, t) => sum + t.size, 0);
    const fill = total - out.length;
    let at = 0;
    let before = 0;
    for (let i = 0; i < fill; i++) {
      while (at < triangles.length - 1 && before + triangles[at]!.size <= (i / fill) * whole) before += triangles[at++]!.size;
      const { face, a, b, c } = triangles[at]!;
      let u = ((i + 1) * 0.754877666) % 1;
      let v = ((i + 1) * 0.569840291) % 1;
      if (u + v > 1) [u, v] = [1 - u, 1 - v];
      out.push({ x: a.x + (b.x - a.x) * u + (c.x - a.x) * v, y: a.y + (b.y - a.y) * u + (c.y - a.y) * v, face, edge: false });
    }
    return out.filter((d) => !hidden(d, d.face));
  };
  let dots = make(count);
  for (let total = count; dots.length < count; ) dots = make((total += Math.max(4, count - dots.length)));
  // Any over the count are left out of the insides, never the edges.
  const over = dots.length - count;
  const inner = dots.filter((d) => !d.edge).length;
  let seen = 0;
  const kept = dots.filter((d) => {
    if (d.edge) return true;
    seen++;
    return Math.floor((seen * over) / inner) === Math.floor(((seen - 1) * over) / inner);
  });
  const colourOf = (d: Dot): FaceColour => {
    const { colour, shape } = faces[d.face]!;
    if (d.edge && colour !== "ball") return "edge";
    if (colour !== "front") return colour;
    // The fronts darken towards the floor.
    const down = (d.y - Math.min(shape[0]!.y, shape[1]!.y)) / (shape[3]!.y - shape[0]!.y);
    return down < 0.33 ? "front" : down < 0.67 ? "frontMid" : "frontLow";
  };
  return {
    places: Float32Array.from(kept.flatMap((d) => [d.x, d.y])),
    face: Uint8Array.from(kept.map((d) => d.face)),
    colour: Uint8Array.from(kept.map((d) => COLOUR_NAMES.indexOf(colourOf(d)))),
  };
}
