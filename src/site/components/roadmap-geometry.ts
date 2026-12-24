/**
 * Pure geometry for "The roadmap" (roadmap.tsx, src/site/motion/roadmap-motion.tsx): the venture
 * profile as a 3D model of hexagonal prisms, and the scroll story's schedule. No DOM, so the motion and
 * the tests share it.
 *
 * Object space is CSS space in design units (1 unit = --u, see BOX): x to the right, y towards the
 * viewer (the front), z up. Everything stands on the ground (z = 0) inside the spin (the yaw), inside
 * the camera (pan, dolly, tilt), seen from PERSPECTIVE units away. A hexagon here is "flat-front": its
 * corners point at 0, 60, ... 300 degrees, so one side faces straight at the viewer.
 */

/** The scene's design box. --u is the largest unit that fits this box in the scene. */
export const BOX = { width: 1000, height: 550 } as const;
export const PERSPECTIVE = 2000;

export type Point = { x: number; y: number };
export type Point3 = Point & { z: number };
const rad = (d: number) => (d * Math.PI) / 180;
const round = (n: number) => Math.round(n * 100) / 100;
export const polar = (angle: number, r: number): Point => ({ x: round(r * Math.cos(rad(angle))), y: round(r * Math.sin(rad(angle))) });
/** A hexagon's six corners, from 0 degrees, clockwise on screen. */
export const hexCorners = (r: number) => [0, 1, 2, 3, 4, 5].map((i) => polar(60 * i, r));
/** The distance from a hexagon's centre to the middle of a side. */
export const apothem = (r: number) => round((r * Math.sqrt(3)) / 2);

/** The base slab (the venture), its thickness, and the six columns on its corners (the six dimensions). */
export const R = 170;
export const SLAB = 22;
export const COLUMN = { r: 26, at: 0.74 } as const;
export const DIMENSIONS = [0, 1, 2, 3, 4, 5] as const;
export const columnAt = (i: number): Point => polar(60 * i, round(COLUMN.at * R));

/** One notch is one stage of height on a column. */
export const NOTCH = 16;
/** The profile in notches, as answered at the Benchmark. */
export const ANSWERED = [3, 5, 4, 6, 5, 6] as const;
/** The weakest dimension after the review: the front-left column. */
export const WEAKEST = 2;
/** The review: each column's evidence slab is accepted, weak, or sent back for more. The weak column
 *  steps down a notch; the overridden column steps up a notch and gets a written reason. */
export const VERDICTS = ["accepted", "accepted", "weak", "more", "accepted", "accepted"] as const;
export type Verdict = (typeof VERDICTS)[number];
export const MORE = VERDICTS.indexOf("more");
export const OVERRIDDEN = 0;
export const REVIEWED: readonly number[] = ANSWERED.map((n, i) => (i === WEAKEST ? n - 1 : i === OVERRIDDEN ? n + 1 : n));
/** The plan's target for the weakest column, reached at the Endline; the Midline is half way. */
export const TARGET = 5;
export const MIDLINE: readonly number[] = REVIEWED.map((n, i) => (i === WEAKEST ? n + 1 : n));
export const ENDLINE: readonly number[] = REVIEWED.map((n, i) => (i === WEAKEST ? TARGET : n));

/** An evidence slab: a thin panel clipped to the front of a column, standing `gap` off it until accepted. */
export const EVIDENCE = { width: 22, height: 30, lift: 6, gap: 6, slide: 44, floatY: 90, floatZ: 90, floatTurn: 24 } as const;
export const slabAt = (i: number): Point => ({ x: columnAt(i).x, y: round(columnAt(i).y + apothem(COLUMN.r) + 2) });
/** The written reason: a slip beside the overridden column's slab. */
export const SLIP = { width: 14, height: 22, dx: 18, drop: 40 } as const;
/** Save and return: a bookmark flag on the front of the base. */
export const FLAG = { x: 0, y: round(apothem(R) * 0.62), width: 20, height: 40, drop: 120 } as const;

/** Step 1: the cohort. Seven small prisms in a honeycomb; the centre one grows into the base. */
export const CELL_R = 94;
export const CELL_SCALE = round(CELL_R / R);
export const CELLS: readonly Point[] = [{ x: 0, y: 0 }, ...DIMENSIONS.map((i) => polar(30 + 60 * i, round(Math.sqrt(3) * CELL_R + 10)))];
export const CELL_RISE = 70;
export const CELL_SINK = 90;
/** The invitation: a small lime hexagon landing on each cell. */
/** `lift` keeps it clear of the cell's top, so the two never fight over depth. */
export const TAG = { r: 26, drop: 90, lift: 4 } as const;

/** Step 4: the plan, three lime steps climbing the weakest column towards the target outline. */
const RAMP_STEP = ((TARGET - REVIEWED[WEAKEST]!) * NOTCH) / 3;
export const RAMP = [0.9, 0.75, 0.6].map((f, i) => ({ r: round(COLUMN.r * f), z: round(SLAB + REVIEWED[WEAKEST]! * NOTCH + i * RAMP_STEP), h: round(RAMP_STEP) }));
export const RAMP_DROP = 40;

/** Step 5: three tiers in time, rising to the right: the Benchmark and Midline as outlines, the Endline
 *  solid. They rise a little past their place and settle in the closing step. */
export const TIER = { x: 150, z: 135 } as const;
export const TIER_RISE = 1.06;
/** The lime line through the weakest column of all three tiers: through the middle of each (they lie on
 *  one straight line, as the column grows by the same step each checkpoint), from the base slab's top
 *  to the top of the Endline's column, standing just in front of the columns. */
export const THREAD = (() => {
  const w = WEAKEST;
  const slope = (2 * TIER.x) / (2 * TIER.z + ((ENDLINE[w]! - REVIEWED[w]!) * NOTCH) / 2);
  const x0 = -((REVIEWED[w]! * NOTCH) / 2) * slope;
  const x1 = 2 * TIER.x + ((ENDLINE[w]! * NOTCH) / 2) * slope;
  const dz = 2 * TIER.z + ENDLINE[w]! * NOTCH;
  const foot = slabAt(w);
  return { x: round(foot.x + x0), y: round(foot.y + 4), z: SLAB, length: round(Math.hypot(x1 - x0, dz)), angle: round((Math.atan2(x1 - x0, dz) * 180) / Math.PI), slope };
})();

/** The camera: pan (units, on screen), dolly (units, towards the viewer), tilt (degrees from looking
 *  straight down) and yaw (degrees). */
export type Camera = { x: number; y: number; z: number; tilt: number; yaw: number };
/** One pose per block: 1 to 5 the steps, 6 the closing (the final frame, in the CSS). The object
 *  keeps clear of the side the block's text is on. */
export const POSES: readonly Camera[] = [
  { x: 250, y: 0, z: -290, tilt: 40, yaw: -8 },
  { x: -40, y: 0, z: 420, tilt: 54, yaw: 6 },
  { x: 80, y: 30, z: 700, tilt: 72, yaw: 22 },
  { x: -20, y: 50, z: 700, tilt: 58, yaw: 40 },
  { x: 0, y: 160, z: -400, tilt: 64, yaw: 24 },
  { x: -215, y: 130, z: 160, tilt: 62, yaw: 30 },
];
export const FINAL = POSES[POSES.length - 1]!;
/** The final frame on its own (no text beside it, without motion or on small screens): centred in its box. */
export const CENTRED: Camera = { ...FINAL, x: -152, y: 120 };

/** Timeline units. Each block has STEP units. */
export const STEP = 4;
export const BLOCKS = 6;
export const TOTAL = STEP * BLOCKS;
export const stepStart = (block: number) => (block - 1) * STEP;
/** Every camera move: from `lead` before a block starts to `tail` after it. */
export const CAMERA = { lead: 1.6, tail: 1.2 } as const;
/** The text: the last block fades out before the next fades in, on the other side. */
export const FADE = { out: 0.9, in: 0.9, duration: 0.5 } as const;
export const SIDES = ["left", "right", "left", "right", "left", "right"] as const;

/** The sine.inOut ease GSAP uses for every camera and tier move (TURN_EASE in roadmap-motion.tsx). */
export const sineInOut = (t: number) => (1 - Math.cos(Math.PI * Math.min(1, Math.max(0, t)))) / 2;
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

/** The camera at time t, as the timeline moves it. */
export function cameraAt(t: number): Camera {
  let pose = POSES[0]!;
  for (let block = 2; block <= BLOCKS; block++) {
    const from = stepStart(block) - CAMERA.lead;
    if (t <= from) break;
    const k = sineInOut((t - from) / (CAMERA.lead + CAMERA.tail));
    const next = POSES[block - 1]!;
    if (k < 1) return { x: lerp(pose.x, next.x, k), y: lerp(pose.y, next.y, k), z: lerp(pose.z, next.z, k), tilt: lerp(pose.tilt, next.tilt, k), yaw: lerp(pose.yaw, next.yaw, k) };
    pose = next;
  }
  return pose;
}

/** A block's text opacity at time t (linear fades, as the timeline's). */
export function textOpacity(block: number, t: number): number {
  const fadeIn = block === 1 ? 1 : Math.min(1, Math.max(0, (t - stepStart(block) - FADE.in) / FADE.duration));
  const fadeOut = block === BLOCKS ? 1 : 1 - Math.min(1, Math.max(0, (t - (stepStart(block + 1) - FADE.out)) / FADE.duration));
  return Math.min(fadeIn, fadeOut);
}

/** When each part of the story plays (timeline units), shared by the motion and the footprint. */
const s = stepStart;
export const TIMES = {
  cellsRise: { at: 0.1, each: 0.18, duration: 0.5 },
  tagsLand: { at: 1.7, each: 0.1, duration: 0.3 },
  cellsSink: { at: s(2) - 1.3, duration: 0.9 },
  baseGrows: { at: s(2) - 0.8, duration: 1.2 },
  columnsGrow: { at: s(2) + 0.5, each: 0.3, duration: 0.6 },
  slabsClip: { at: s(2) + 1.4, each: 0.25, duration: 0.4 },
  flagDrops: { at: s(2) + 3, duration: 0.6 },
  accept: { at: s(3) + 0.8, each: 0.3, duration: 0.4 },
  weak: { at: s(3) + 2.1, duration: 0.5 },
  more: { at: s(3) + 2.6, duration: 0.9 },
  override: { at: s(3) + 3, duration: 0.5 },
  dim: { at: s(4) + 0.4, duration: 0.6 },
  target: { at: s(4) + 0.9, duration: 0.5 },
  ramp: { at: s(4) + 1.4, each: 0.5, duration: 0.45 },
  undim: { at: s(5) + 0.2, duration: 0.5 },
  grow: { at: s(5) + 0.4, duration: 0.8 },
  // The outlines appear only once the venture has lifted clear of them (no two faces in one plane).
  ghosts: { at: s(5) + 1.4, duration: 0.6 },
  rise: { at: s(5) + 0.9, duration: 1.5 },
  thread: { at: s(5) + 2.6, duration: 0.9 },
  settle: { at: s(6) + 0.3, duration: 1.2 },
} as const;

/** Where the Midline tier (k = 1) or the Endline tier (k = 2) is at time t. */
export function tierAt(k: 1 | 2, t: number): Point3 {
  const up = sineInOut((t - TIMES.rise.at) / TIMES.rise.duration);
  const down = sineInOut((t - TIMES.settle.at) / TIMES.settle.duration);
  return { x: k * TIER.x * up, y: 0, z: k * TIER.z * up * lerp(TIER_RISE, 1, down) };
}

/** Where an object point lands in the scene, in units from the scene's centre, and its scale. */
export function project(p: Point3, camera: Camera): Point & { scale: number } {
  const c = Math.cos(rad(camera.yaw));
  const sn = Math.sin(rad(camera.yaw));
  const x = p.x * c - p.y * sn;
  const y = p.x * sn + p.y * c;
  const a = rad(camera.tilt);
  const y2 = y * Math.cos(a) - p.z * Math.sin(a);
  const z2 = y * Math.sin(a) + p.z * Math.cos(a) + camera.z;
  const scale = PERSPECTIVE / (PERSPECTIVE - z2);
  return { x: (x + camera.x) * scale, y: (y2 + camera.y) * scale, scale };
}

const NONE: Point3 = { x: 0, y: 0, z: 0 };
const hexAt = (c: Point, r: number, z: number, o: Point3 = NONE): Point3[] => hexCorners(r).map((p) => ({ x: c.x + p.x + o.x, y: c.y + p.y + o.y, z: z + o.z }));
const prism = (c: Point, r: number, z0: number, z1: number, o?: Point3) => [...hexAt(c, r, z0, o), ...hexAt(c, r, z1, o)];
const panel = (c: Point, w: number, z0: number, z1: number, o: Point3 = NONE): Point3[] =>
  [-w / 2, w / 2].flatMap((dx) => [z0, z1].map((z) => ({ x: c.x + dx + o.x, y: c.y + o.y, z: z + o.z })));
const between = (t: number, from: number, to: number) => t >= from && t <= to;
const TALLEST = Math.max(...ANSWERED, ...REVIEWED, ...ENDLINE);

/**
 * Every point the drawing can reach while it is shown at time t, at its furthest along its move (so the
 * footprint is never smaller than what is drawn). The footprint test projects these at every sample.
 */
export function reachAt(t: number): Point3[] {
  const points: Point3[] = [];
  const add = (list: Point3[]) => points.push(...list);
  const T = TIMES;
  const top = tierAt(2, t);
  // The cohort and its invitations, until they have sunk away.
  if (t <= T.cellsSink.at + T.cellsSink.duration) for (const c of CELLS.slice(1)) add(prism(c, CELL_R, -CELL_SINK, SLAB + TAG.drop));
  // The base (the centre cell grows into it), from rising out of the ground to the top tier.
  const risen = T.cellsRise.at + T.cellsRise.duration;
  add(prism({ x: 0, y: 0 }, R, t <= risen ? -CELL_RISE : 0, SLAB + (t < T.cellsSink.at ? TAG.drop : 0), top));
  if (t >= T.columnsGrow.at) for (const i of DIMENSIONS) add(prism(columnAt(i), COLUMN.r, SLAB, SLAB + TALLEST * NOTCH, top));
  if (t >= T.slabsClip.at)
    for (const i of DIMENSIONS) add(panel({ x: slabAt(i).x, y: slabAt(i).y + EVIDENCE.slide }, EVIDENCE.width, SLAB + EVIDENCE.lift, SLAB + EVIDENCE.lift + EVIDENCE.height, top));
  if (between(t, T.more.at, T.more.at + T.more.duration)) {
    const m = slabAt(MORE);
    add(panel({ x: m.x, y: m.y + EVIDENCE.floatY }, EVIDENCE.height + EVIDENCE.width, SLAB + EVIDENCE.lift, SLAB + EVIDENCE.floatZ + EVIDENCE.height + EVIDENCE.width, top));
  }
  if (t >= T.flagDrops.at) add(panel(FLAG, FLAG.width * 2, SLAB, SLAB + FLAG.height + FLAG.drop, top));
  if (t >= T.override.at) add(panel({ x: slabAt(OVERRIDDEN).x + SLIP.dx, y: slabAt(OVERRIDDEN).y }, SLIP.width, SLAB, SLAB + SLIP.height + SLIP.drop, top));
  if (between(t, T.target.at, T.grow.at + T.grow.duration)) add(prism(columnAt(WEAKEST), COLUMN.r + 4, SLAB, SLAB + TARGET * NOTCH + RAMP_DROP, top));
  if (t >= T.ghosts.at) {
    add(prism({ x: 0, y: 0 }, R, 0, SLAB + TALLEST * NOTCH));
    add(prism({ x: 0, y: 0 }, R, 0, SLAB + TALLEST * NOTCH, tierAt(1, t)));
  }
  if (t >= T.thread.at) {
    const rad = (THREAD.angle * Math.PI) / 180;
    add([THREAD, { x: THREAD.x + THREAD.length * Math.sin(rad), y: THREAD.y, z: THREAD.z + THREAD.length * Math.cos(rad) }]);
  }
  return points;
}

/** The final frame's drawing exactly (for the size test): three tiers and the flag on the top one. */
export function finalPoints(): Point3[] {
  const top = { x: 2 * TIER.x, y: 0, z: 2 * TIER.z };
  const mid = { x: TIER.x, y: 0, z: TIER.z };
  const profileAt = (profile: readonly number[], o: Point3) => [
    ...prism({ x: 0, y: 0 }, R, 0, SLAB, o),
    ...DIMENSIONS.flatMap((i) => prism(columnAt(i), COLUMN.r, SLAB, SLAB + profile[i]! * NOTCH, o)),
  ];
  return [...profileAt(REVIEWED, NONE), ...profileAt(MIDLINE, mid), ...profileAt(ENDLINE, top), ...panel(FLAG, FLAG.width, SLAB, SLAB + FLAG.height, top)];
}

/** The convex hull of some points (monotone chain). */
export function hull(points: readonly Point[]): Point[] {
  const p = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  if (p.length < 3) return p;
  const cross = (o: Point, a: Point, b: Point) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const chain = (list: Point[]) => {
    const out: Point[] = [];
    for (const q of list) {
      while (out.length >= 2 && cross(out[out.length - 2]!, out[out.length - 1]!, q) <= 0) out.pop();
      out.push(q);
    }
    return out.slice(0, -1);
  };
  return [...chain(p), ...chain([...p].reverse())];
}

export type Rect = { left: number; top: number; right: number; bottom: number };
/** Whether a convex polygon and a rectangle overlap (separating axes). */
export function polygonMeetsRect(poly: readonly Point[], r: Rect): boolean {
  const corners = [
    { x: r.left, y: r.top },
    { x: r.right, y: r.top },
    { x: r.right, y: r.bottom },
    { x: r.left, y: r.bottom },
  ];
  const axes: Point[] = [
    { x: 1, y: 0 },
    { x: 0, y: 1 },
  ];
  poly.forEach((a, i) => {
    const b = poly[(i + 1) % poly.length]!;
    axes.push({ x: -(b.y - a.y), y: b.x - a.x });
  });
  return axes.every((ax) => {
    const pa = poly.map((p) => p.x * ax.x + p.y * ax.y);
    const pb = corners.map((p) => p.x * ax.x + p.y * ax.y);
    return Math.max(...pa) > Math.min(...pb) && Math.max(...pb) > Math.min(...pa);
  });
}
