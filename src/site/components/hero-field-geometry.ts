/**
 * Pure geometry for the home hero's drifting hexagonal slabs (drawn by src/site/motion/hero-flow.ts).
 * No DOM and no canvas, so all of it can be tested on its own. Everything "random" comes from a seeded
 * generator.
 */

export type Point = { x: number; y: number };
export type Rect = { left: number; top: number; right: number; bottom: number };
type Vec3 = readonly [number, number, number];

const clamp = (n: number) => Math.min(1, Math.max(0, n));
const smooth = (n: number) => clamp(n) ** 2 * (3 - 2 * clamp(n));
const rad = (d: number) => (d * Math.PI) / 180;

// The slabs -------------------------------------------------------------------------------------

export const SEED = 192;
export const COUNT = { wide: 140, small: 60 } as const;
export const SMALL_WIDTH = 768;
export const slabCount = (width: number, touch: boolean) => (touch || width < SMALL_WIDTH ? COUNT.small : COUNT.wide);

/** Diameters in px at a 1280px wide window; thickness is a share of the diameter. */
export const DIAMETER = { min: 10, max: 26 } as const;
export const THICKNESS = 0.14;
/** A slab smaller than this on screen (px, at rest) is drawn as one lit hexagon instead of all its faces. */
export const DETAIL_PX = 14;
/** Size and strength from far (depth 0) to near (depth 1). */
export const DEPTH = { scale: [0.6, 1.3], alpha: [0.6, 1] } as const;
export const LIME_SHARE = 1 / 6;
/** A slab crosses in about this long (the near ones a little faster) and turns once in about TURN_S. */
export const CROSS_S = 30;
export const TURN_S = 10;
/** How far outside the hero a slab leaves and enters (px). */
export const MARGIN = 60;
/** Kept free above the hero's bottom edge (px), so no slab or shadow is ever cut off along it. */
export const FOOT = 48;
export const MAX_STEP_S = 0.05;

export const sizeFactor = (width: number) => Math.min(1.25, Math.max(0.8, width / 1280));

/** A small seeded generator (mulberry32): the same seed gives the same numbers, each 0 to 1. */
export function prng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface Slab {
  id: number;
  /** How often it has re-entered; part of its seed. */
  lap: number;
  /** Its place across the hero and its margins, and down the hero: 0 to 1. */
  x: number;
  y: number;
  /** 0 far, 1 near. */
  depth: number;
  /** px, before the depth's scale. */
  diameter: number;
  lime: boolean;
  /** How far it has tumbled (radians), its speed, and how much of it goes to each axis. The three turns
   *  run at different rates, so the axis it turns about changes slowly. */
  turned: number;
  spin: number;
  rates: Vec3;
  phase: Vec3;
  /** 0 at rest, 1 fully lifted by the pointer. */
  lift: number;
}

export function makeSlab(id: number, lap: number, x: number, y?: number, seed = SEED): Slab {
  const r = prng(Math.imul(seed, 7919) + Math.imul(id + 1, 104729) + Math.imul(lap, 15485863));
  const anyY = r();
  const depth = r();
  const sign = () => (r() < 0.5 ? -1 : 1);
  const raw = [sign() * (0.5 + r() * 0.5), sign() * (0.3 + r() * 0.5), sign() * (0.1 + r() * 0.3)] as const;
  const length = Math.hypot(...raw);
  const size = r();
  return {
    id,
    lap,
    x,
    y: y ?? anyY,
    depth,
    diameter: DIAMETER.min + size * (DIAMETER.max - DIAMETER.min),
    lime: r() < LIME_SHARE,
    turned: 0,
    // The small ones turn a little faster.
    spin: ((2 * Math.PI) / TURN_S) * (1 + r() * 0.15) * (1.15 - 0.15 * size),
    rates: [raw[0] / length, raw[1] / length, raw[2] / length],
    phase: [r() * 2 * Math.PI, r() * 2 * Math.PI, r() * 2 * Math.PI],
    lift: 0,
  };
}

/** The first set, spread evenly but not in rows: one per column, their heights from the golden ratio. */
export function makeSlabs(count: number, seed = SEED): Slab[] {
  const r = prng(seed);
  return Array.from({ length: count }, (_, i) => makeSlab(i, 0, (i + r()) / count, (((i + 1) * 0.618034) % 1) * 0.98 + 0.02, seed));
}

const crossing = (depth: number) => CROSS_S / (0.85 + 0.3 * depth);

/** One step of the flow: right to left, tumbling. Past the left edge it comes back on the right as a new slab. */
export function flow(slab: Slab, seconds: number, seed = SEED): Slab {
  const dt = Math.min(MAX_STEP_S, Math.max(0, seconds));
  const x = slab.x - dt / crossing(slab.depth);
  if (x < 0) return makeSlab(slab.id, slab.lap + 1, x + 1, undefined, seed);
  return { ...slab, x, turned: slab.turned + slab.spin * dt };
}

export const between = ([a, b]: readonly [number, number], k: number) => a + (b - a) * k;
export const centreOf = (slab: Pick<Slab, "x" | "y">, width: number, height: number): Point => ({ x: slab.x * (width + 2 * MARGIN) - MARGIN, y: slab.y * (height - FOOT) });
/** Its diameter on screen at rest (px). */
export const sizeOnScreen = (slab: Pick<Slab, "diameter" | "depth">, width: number) => slab.diameter * sizeFactor(width) * between(DEPTH.scale, slab.depth);

// The pointer and the text ------------------------------------------------------------------------

export const LIFT = { radius: 140, scale: 1.25, easeS: 0.25, turn: 0.5 } as const;
export const LINES = { max: 6, from: 0.25 } as const;

/** How much a slab at this distance from the pointer lifts: fully when near, not at all from the radius on. */
export const liftTarget = (distance: number) => 1 - smooth((distance / LIFT.radius - 0.5) / 0.5);
/** Eases towards the target: 95% of the way in LIFT.easeS, the same way back. */
export const easeLift = (lift: number, target: number, seconds: number) => target + (lift - target) * Math.exp((-3 * seconds) / LIFT.easeS);

/** The nearest pairs among the lifted slabs, at most LINES.max. */
export function linePairs(places: readonly (Point & { lift: number })[]): [number, number][] {
  const lifted = places.map((p, i) => ({ ...p, i })).filter((p) => p.lift > LINES.from);
  return lifted
    .flatMap((a, n) => lifted.slice(n + 1).map((b) => ({ pair: [a.i, b.i] as [number, number], d: Math.hypot(a.x - b.x, a.y - b.y) })))
    .sort((a, b) => a.d - b.d)
    .slice(0, LINES.max)
    .map((p) => p.pair);
}

/** Behind the words the slabs are drawn at this share of their strength, with a soft edge (px). */
export const QUIET = { alpha: 0.3, edge: 70 } as const;
export function quietAt(p: Point, reach: number, rects: readonly Rect[]): number {
  const gap = Math.min(Infinity, ...rects.map((r) => Math.hypot(Math.max(r.left - p.x, 0, p.x - r.right), Math.max(r.top - p.y, 0, p.y - r.bottom)))) - reach;
  return QUIET.alpha + (1 - QUIET.alpha) * smooth(gap / QUIET.edge);
}

// Drawing in 3D: x right, y down, z towards the viewer -----------------------------------------------

const CAMERA_PX = 900;
const HEX = [0, 1, 2, 3, 4, 5].map((i) => [Math.cos(rad(60 * i)), Math.sin(rad(60 * i))] as const);

export function rotate([x, y, z]: Vec3, [ax, ay, az]: Vec3): Vec3 {
  const y1 = y * Math.cos(ax) - z * Math.sin(ax);
  const z1 = y * Math.sin(ax) + z * Math.cos(ax);
  const x2 = x * Math.cos(ay) + z1 * Math.sin(ay);
  const z2 = -x * Math.sin(ay) + z1 * Math.cos(ay);
  return [x2 * Math.cos(az) - y1 * Math.sin(az), x2 * Math.sin(az) + y1 * Math.cos(az), z2];
}

export interface Face {
  kind: "top" | "bottom" | "side";
  points: Point[];
  /** Its middle's distance towards the viewer; faces are painted from the lowest. */
  z: number;
  facing: boolean;
}

/** A slab's eight faces as drawn, relative to its centre, the farthest first. `towards` is the pointer from
 *  the slab's centre: a lifted slab turns a little to face it. */
export function slabFaces(slab: Slab, radius: number, towards: Point = { x: 0, y: 0 }): Face[] {
  const angles = slab.rates.map((rate, i) => slab.phase[i]! + rate * slab.turned) as unknown as Vec3;
  const lean = (d: number) => Math.max(-1, Math.min(1, d / LIFT.radius)) * LIFT.turn * slab.lift;
  const turn: Vec3 = [-lean(towards.y), lean(towards.x), 0];
  const half = radius * THICKNESS;
  const corners = [half, -half].flatMap((z) => HEX.map(([x, y]) => rotate(rotate([x * radius, y * radius, z], angles), turn)));
  const face = (kind: Face["kind"], ids: number[]): Face => {
    const at = ids.map((i) => corners[i]!);
    const points = at.map(([x, y, z]) => ({ x: (x * CAMERA_PX) / (CAMERA_PX - z), y: (y * CAMERA_PX) / (CAMERA_PX - z) }));
    // Corners run clockwise on screen when a face looks at the viewer.
    const area = points.reduce((sum, p, i) => sum + p.x * points[(i + 1) % points.length]!.y - points[(i + 1) % points.length]!.x * p.y, 0);
    return { kind, points, z: at.reduce((sum, p) => sum + p[2], 0) / at.length, facing: area > 0 };
  };
  return [
    face("top", [0, 1, 2, 3, 4, 5]),
    face("bottom", [11, 10, 9, 8, 7, 6]),
    ...HEX.map((_, i) => face("side", [i, i + 6, ((i + 1) % 6) + 6, (i + 1) % 6])),
  ].sort((a, b) => a.z - b.z);
}

/** The slabs from far to near. */
export const paintOrder = <T extends Pick<Slab, "depth">>(slabs: readonly T[]): T[] => [...slabs].sort((a, b) => a.depth - b.depth);

/** The outline round a set of points (convex hull), in order. */
export function outline(points: readonly Point[]): Point[] {
  const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  const half = (list: Point[]) => {
    const out: Point[] = [];
    for (const p of list) {
      while (out.length > 1) {
        const [a, b] = [out[out.length - 2]!, out[out.length - 1]!];
        if ((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x) > 0) break;
        out.pop();
      }
      out.push(p);
    }
    return out.slice(0, -1);
  };
  return [...half(sorted), ...half(sorted.reverse())];
}

