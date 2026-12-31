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

export const SEED = 368;
export const COUNT = { wide: 280, small: 168 } as const;
export const SMALL_WIDTH = 768;
export const slabCount = (width: number, touch: boolean) => (touch || width < SMALL_WIDTH ? COUNT.small : COUNT.wide);
/** The few outside the cone (see "The stragglers"). */
export const STRAY_COUNT = { wide: 12, small: 7 } as const;
export const strayCount = (width: number, touch: boolean) => (slabCount(width, touch) === COUNT.wide ? STRAY_COUNT.wide : STRAY_COUNT.small);

/** Diameters in px at a 1280px wide window; thickness is a share of the diameter. */
export const DIAMETER = { min: 10, max: 26 } as const;
export const THICKNESS = 0.14;
/** A slab smaller than this on screen (px, at rest) is drawn as one lit hexagon instead of all its faces. */
export const DETAIL_PX = 14;
/** And smaller than this, as one flat hexagon with no edge and no shadow. */
export const FLAT_PX = 10;
/** Farther than this (depth), or fully behind the words, a slab is drawn without its hidden faces and gradients. */
export const FAR = 0.5;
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
  /** How far the pointer has drawn it from its place in the flow (px). */
  pull: Point;
  /** The space it keeps between its edge and the pointer (px). */
  gap: number;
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
    pull: { x: 0, y: 0 },
    gap: between(PULL.gap, r()),
  };
}

/** The cone's first set, spread evenly but not in rows: one per column, their heights from the golden ratio. */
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

// The cone ----------------------------------------------------------------------------------------

/** The cone's height at the hero's left edge, as a share of its height at the right edge (the full hero). */
export const CONE_LEFT = 0.65;
/** That share at x px from the hero's left edge: a straight taper, level outside the hero. */
export const coneFactor = (x: number, width: number) => 1 - (1 - CONE_LEFT) * (1 - clamp(x / width));
/** Half the cone's height at x (px), either side of the hero's middle. */
export const coneHalf = (x: number, width: number, height: number) => (height / 2) * coneFactor(x, width);

/** Where the flow has a slab: its height at the right edge, drawn in towards the middle as the cone narrows. */
export function centreOf(slab: Pick<Slab, "x" | "y">, width: number, height: number): Point {
  const x = slab.x * (width + 2 * MARGIN) - MARGIN;
  return { x, y: height / 2 + (slab.y * (height - FOOT) - height / 2) * coneFactor(x, width) };
}
/** Its diameter on screen at rest (px). */
export const sizeOnScreen = (slab: Pick<Slab, "diameter" | "depth">, width: number) => slab.diameter * sizeFactor(width) * between(DEPTH.scale, slab.depth);

// The stragglers ------------------------------------------------------------------------------------
// A few small, faint slabs in the two empty corners on the left, above and below the cone.

/** `from`: where they appear, as shares of the width. `clear`: px kept free between one and the cone. */
export const STRAY = { scale: 0.7, alpha: 0.6, from: [0.08, 0.45], crossS: 90, fadeInS: 1.5, fadeOutPx: 60, clear: 4 } as const;

export interface Straggler extends Slab {
  /** Its corner: above the cone or below it. */
  side: -1 | 1;
  /** Seconds since it appeared. `x` is where it appeared and `y` its height, each 0 to 1 within the free space. */
  age: number;
}
export const isStray = (slab: Slab): slab is Straggler => "side" in slab;

export function makeStraggler(id: number, lap: number, age = 0, seed = SEED): Straggler {
  const slab = makeSlab(1000 + id, lap, prng(Math.imul(seed, 31) + Math.imul(id + 1, 7907) + Math.imul(lap, 6151))(), undefined, seed);
  return { ...slab, id, diameter: slab.diameter * STRAY.scale, side: (id + lap) % 2 ? 1 : -1, age };
}
/** The first set, already faded in. */
export const makeStragglers = (count: number, seed = SEED): Straggler[] => Array.from({ length: count }, (_, i) => makeStraggler(i, 0, STRAY.fadeInS, seed));

/** The room a straggler needs around its centre, also when lifted (px). */
const roomOf = (slab: Straggler, width: number) => (sizeOnScreen(slab, width) / 2) * LIFT.scale + STRAY.clear;

/** Where it is: it keeps its height while it drifts left, and the corner only opens up that way. */
export function strayAt(slab: Straggler, width: number, height: number): Point {
  const room = roomOf(slab, width);
  // The free space below also gives up the strip kept clear at the hero's foot; it narrows to the right,
  // so appear no further right than it fits.
  const spare = slab.side < 0 ? room : Math.max(FOOT, room);
  const fits = width * (1 - (2 * (room + spare)) / (height * (1 - CONE_LEFT)));
  const born = between([STRAY.from[0], Math.max(STRAY.from[0], Math.min(STRAY.from[1], fits / width))], slab.x) * width;
  const free = Math.max(0, height / 2 - coneHalf(born, width, height) - room - spare);
  return { x: born - (width * slab.age) / STRAY.crossS, y: height / 2 + slab.side * (coneHalf(born, width, height) + room + free * slab.y) };
}
/** In over its first moments, out before the left edge. */
export const strayAlpha = (slab: Straggler, x: number) => STRAY.alpha * smooth(slab.age / STRAY.fadeInS) * smooth(x / STRAY.fadeOutPx);

/** One step of its drift; once it has faded out it appears somewhere else, as a new one. */
export function drift(slab: Straggler, seconds: number, width: number, height: number, seed = SEED): Straggler {
  const dt = Math.min(MAX_STEP_S, Math.max(0, seconds));
  if (strayAt(slab, width, height).x <= 0) return makeStraggler(slab.id, slab.lap + 1, 0, seed);
  return { ...slab, age: slab.age + dt, turned: slab.turned + slab.spin * dt };
}

/** A slab's place without the pointer. */
export const restOf = (slab: Slab, width: number, height: number): Point => (isStray(slab) ? strayAt(slab, width, height) : centreOf(slab, width, height));

// The band ------------------------------------------------------------------------------------------
// The same slabs behind the other public pages' titles (src/site/components/slab-band.tsx): fewer, over the
// band's whole height, with no cone and no stragglers.

export const BAND_COUNT = { wide: 60, small: 36 } as const;
export const bandCount = (width: number, touch: boolean) => (slabCount(width, touch) === COUNT.wide ? BAND_COUNT.wide : BAND_COUNT.small);
/** Every sixth is lime, for good: with so few, leaving it to chance would often show none. */
export const inBand = (slab: Slab): Slab => ({ ...slab, lime: slab.id % 6 === 3 });
/** Where the flow has a slab in the band. */
export const bandPlace = (slab: Pick<Slab, "x" | "y">, width: number, height: number): Point => ({ x: slab.x * (width + 2 * MARGIN) - MARGIN, y: slab.y * height });

// The pointer and the text ------------------------------------------------------------------------

/** `share`: the most of the way to the pointer a slab goes. `gap`: px kept between the two. `in` and `out`:
 *  seconds to get there and to go back. */
export const PULL = { radius: 200, share: 0.65, gap: [16, 24], in: 0.35, out: 0.6 } as const;
/** `turn`: the most it turns to face the pointer (radians), reached when drawn `full` px. */
export const LIFT = { scale: 1.25, turn: 0.5, full: 60 } as const;
export const LINES = { max: 6, from: 0.25 } as const;

/** How much of the pull a slab at this distance feels: all of it when near, none from the radius on. */
export const pullAt = (distance: number) => 1 - smooth((distance / PULL.radius - 0.15) / 0.85);
/** Eases towards the target: 95% of the way in `time` seconds. */
export const ease = (from: number, to: number, seconds: number, time: number) => to + (from - to) * Math.exp((-3 * seconds) / time);
/** The nearest a slab's centre comes to the pointer (px): the gap is measured from its edge. */
export const nearest = (slab: Slab, width: number) => (sizeOnScreen(slab, width) / 2) * LIFT.scale + slab.gap;

/** Where the pointer wants a slab, from its place in the flow: lifted, and drawn closer but never too close. */
export function pullTarget(slab: Slab, pointer: Point | null, width: number, height: number): { lift: number; pull: Point } {
  const none = { lift: 0, pull: { x: 0, y: 0 } };
  if (!pointer) return none;
  const rest = restOf(slab, width, height);
  const to = { x: pointer.x - rest.x, y: pointer.y - rest.y };
  const distance = Math.hypot(to.x, to.y);
  // Nothing is held on to while it leaves or enters outside the hero.
  const lift = pullAt(distance) * clamp((Math.min(rest.x, width - rest.x) + MARGIN) / MARGIN);
  if (!lift) return none;
  const wanted = distance * (1 - PULL.share * lift);
  const kept = Math.max(wanted, nearest(slab, width));
  const share = distance ? 1 - kept / distance : 0;
  const pull = { x: to.x * share, y: to.y * share };
  if (!distance) pull.y = -kept;
  // Never into the strip at the hero's foot, and a straggler never into the cone.
  let y = Math.min(rest.y + pull.y, height - FOOT);
  if (isStray(slab)) {
    const edge = height / 2 + slab.side * (coneHalf(rest.x + pull.x, width, height) + roomOf(slab, width));
    y = slab.side < 0 ? Math.min(y, edge) : Math.max(y, edge);
  }
  return { lift, pull: { x: pull.x, y: y - rest.y } };
}

/** One step towards that, quicker in than out. */
export function attract<T extends Slab>(slab: T, pointer: Point | null, seconds: number, width: number, height: number): T {
  // At rest and nothing pulls: always so on touch.
  if (!pointer && !slab.lift && !slab.pull.x && !slab.pull.y) return slab;
  const target = pullTarget(slab, pointer, width, height);
  const time = target.lift > 0 ? PULL.in : PULL.out;
  return {
    ...slab,
    lift: ease(slab.lift, target.lift, seconds, time),
    pull: { x: ease(slab.pull.x, target.pull.x, seconds, time), y: ease(slab.pull.y, target.pull.y, seconds, time) },
  };
}
/** Where a slab is drawn. */
export function placeOf(slab: Slab, width: number, height: number): Point {
  const rest = restOf(slab, width, height);
  return { x: rest.x + slab.pull.x, y: rest.y + slab.pull.y };
}

/** The nearest pairs among the lifted slabs, at most LINES.max. */
export function linePairs(places: readonly (Point & { lift: number })[]): [number, number][] {
  const lifted = places.map((p, i) => ({ ...p, i })).filter((p) => p.lift > LINES.from);
  return lifted
    .flatMap((a, n) => lifted.slice(n + 1).map((b) => ({ pair: [a.i, b.i] as [number, number], d: Math.hypot(a.x - b.x, a.y - b.y) })))
    .sort((a, b) => a.d - b.d)
    .slice(0, LINES.max)
    .map((p) => p.pair);
}

/** Behind the words the slabs are drawn at this share of their strength, with a soft edge (px). `ink` holds
 *  their colour back further there, so the cone's crowded narrow end stays as quiet as an even field. */
export const QUIET = { alpha: 0.3, edge: 70, ink: 0.4 } as const;
export function quietAt(p: Point, reach: number, rects: readonly Rect[]): number {
  let nearest = Infinity;
  for (const r of rects) {
    const x = Math.max(r.left - p.x, 0, p.x - r.right);
    const y = Math.max(r.top - p.y, 0, p.y - r.bottom);
    nearest = Math.min(nearest, x * x + y * y);
  }
  return QUIET.alpha + (1 - QUIET.alpha) * smooth((Math.sqrt(nearest) - reach) / QUIET.edge);
}

/** What the colours are multiplied by where the strength is `calm`. */
export const inkAt = (calm: number) => calm * between([QUIET.ink, 1], (calm - QUIET.alpha) / (1 - QUIET.alpha));

// Drawing in 3D: x right, y down, z towards the viewer -----------------------------------------------

const CAMERA_PX = 900;
const HEX = [0, 1, 2, 3, 4, 5].map((i) => [Math.cos(rad(60 * i)), Math.sin(rad(60 * i))] as const);

/** A turn about x, then y, then z, its sines worked out once for every vector it is given. */
export function turner([ax, ay, az]: Vec3): (v: Vec3) => Vec3 {
  const [cx, sx, cy, sy, cz, sz] = [Math.cos(ax), Math.sin(ax), Math.cos(ay), Math.sin(ay), Math.cos(az), Math.sin(az)];
  return ([x, y, z]) => {
    const y1 = y * cx - z * sx;
    const z1 = y * sx + z * cx;
    const x2 = x * cy + z1 * sy;
    const z2 = -x * sy + z1 * cy;
    return [x2 * cz - y1 * sz, x2 * sz + y1 * cz, z2];
  };
}
export const rotate = (v: Vec3, angles: Vec3): Vec3 => turner(angles)(v);

export interface Face {
  kind: "top" | "bottom" | "side";
  points: Point[];
  /** Its middle's distance towards the viewer; faces are painted from the lowest. */
  z: number;
  facing: boolean;
}

/** Its three own axes as they stand now: tumbled, and turned a little to face where the pointer draws it. */
function axesOf(slab: Slab): readonly [Vec3, Vec3, Vec3] {
  const angles = slab.rates.map((rate, i) => slab.phase[i]! + rate * slab.turned) as unknown as Vec3;
  const tumble = turner(angles);
  const axes = [tumble([1, 0, 0]), tumble([0, 1, 0]), tumble([0, 0, 1])] as const;
  if (!slab.pull.x && !slab.pull.y) return axes;
  const lean = (d: number) => Math.max(-1, Math.min(1, d / LIFT.full)) * LIFT.turn;
  const turn = turner([-lean(slab.pull.y), lean(slab.pull.x), 0]);
  return [turn(axes[0]), turn(axes[1]), turn(axes[2])];
}

/** A corner where it is drawn, and how near the viewer it is. */
type Corner = Point & { z: number };

function cornersOf(slab: Slab, radius: number, sides: readonly number[]): Corner[] {
  const [u, v, w] = axesOf(slab);
  const half = radius * THICKNESS;
  const out: Corner[] = [];
  for (const side of sides) {
    const rim = side * half;
    for (const [x, y] of HEX) {
      const z = (x * u[2] + y * v[2]) * radius + rim * w[2];
      out.push({
        x: (((x * u[0] + y * v[0]) * radius + rim * w[0]) * CAMERA_PX) / (CAMERA_PX - z),
        y: (((x * u[1] + y * v[1]) * radius + rim * w[1]) * CAMERA_PX) / (CAMERA_PX - z),
        z,
      });
    }
  }
  return out;
}

const TOP = [0, 1, 2, 3, 4, 5] as const;
const BOTTOM = [11, 10, 9, 8, 7, 6] as const;
const UNDER = [5, 4, 3, 2, 1, 0] as const;
const SIDES = HEX.map((_, i) => [i, i + 6, ((i + 1) % 6) + 6, (i + 1) % 6] as const);

function faceOf(kind: Face["kind"], corners: readonly Corner[], ids: readonly number[]): Face {
  const points = ids.map((i) => corners[i]!);
  // Corners run clockwise on screen when a face looks at the viewer.
  let area = 0;
  let z = 0;
  let last = points[points.length - 1]!;
  for (const p of points) {
    area += last.x * p.y - p.x * last.y;
    z += p.z;
    last = p;
  }
  return { kind, points, z: z / points.length, facing: area > 0 };
}

/** A slab's eight faces as drawn, relative to its centre, the farthest first. */
export function slabFaces(slab: Slab, radius: number): Face[] {
  const corners = cornersOf(slab, radius, [1, -1]);
  return [faceOf("top", corners, TOP), faceOf("bottom", corners, BOTTOM), ...SIDES.map((ids) => faceOf("side", corners, ids))].sort((a, b) => a.z - b.z);
}

/** Only the cap that looks at the viewer, if either does: all that is drawn of a small one. */
export function facingCap(slab: Slab, radius: number): Face | undefined {
  const top = faceOf("top", cornersOf(slab, radius, [1]), TOP);
  if (top.facing) return top;
  const bottom = faceOf("bottom", cornersOf(slab, radius, [-1]), UNDER);
  return bottom.facing ? bottom : undefined;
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

