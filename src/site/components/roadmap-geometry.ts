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
/** The framework dimension (0 = the first in the framework's order) whose tower stands on column i.
 *  Chosen so that at the closing yaw (30 degrees) each tower stands on its own vertex of the profile
 *  chart, the first at the top and the rest clockwise: the model flattens into the chart unturned. */
export const dimensionOf = (i: number) => (i + 2) % 6;
/** The column of framework dimension d (the inverse of dimensionOf). */
export const columnOf = (d: number) => (d + 4) % 6;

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
/** The written reason: a ruled slip clipped to the overridden column's front-right face (side 5), which
 *  faces the camera and has nothing in front of it, standing `gap` off the face, `lift` above the base. */
export const SLIP = { width: 26, height: 36, lift: 8, gap: 2, drop: 40, side: 5 } as const;
export const slipAt = (): Point => {
  const c = columnAt(OVERRIDDEN);
  const n = polar(90 + 60 * SLIP.side, apothem(COLUMN.r) + SLIP.gap);
  return { x: round(c.x + n.x), y: round(c.y + n.y) };
};
/** Save and return: a bookmark flag on the front of the base. */
export const FLAG = { x: 0, y: round(apothem(R) * 0.62), width: 20, height: 40, drop: 120 } as const;

/** Step 1: the cohort. Seven small prisms in a honeycomb; the centre one grows into the base and the
 *  six round it, numbered, travel to its corners and become the six towers: cell j (CELLS[j + 1]) to
 *  column j, carrying the number of that column's dimension. */
export const CELL_R = 94;
export const CELL_SCALE = round(CELL_R / R);
export const CELLS: readonly Point[] = [{ x: 0, y: 0 }, ...DIMENSIONS.map((i) => polar(30 + 60 * i, round(Math.sqrt(3) * CELL_R + 10)))];
export const CELL_RISE = 70;
/** A cell's scale on arrival: a column's footprint. */
export const CELL_ARRIVE = round(COLUMN.r / CELL_R);
/** A tower starts as the arriving cell: as high as a slab (in notches). */
export const SEED = round(SLAB / NOTCH);
/** The number on a cell's top: towards the outside of the honeycomb, clear of the invitation. */
export const NUMERAL = { at: 52, size: 30, font: 24, lift: 1 } as const;
/** The invitation: a small lime hexagon landing on each cell, `lift` over its top. It lies on the layer
 *  over the floor (so nothing of the floor is ever sorted over it), stays on its cell and travels with it;
 *  the cell shrinks onto its corner around it (CELL_ARRIVE) until the cell's top is the invitation's size,
 *  and there it becomes its tower's lime cap (TAG.r is COLUMN.r). */
export const TAG = { r: 26, drop: 90, lift: 4 } as const;
/** The towers' lime caps: their top faces as the invitations became them. They ease to the towers' own
 *  top tone as the review starts, so lime keeps its later meaning (accepted evidence); true keeps them
 *  lime through every step. The cap lies `lift` units over the tower's top (one notch's, stretched with
 *  the tower), so the two never share a plane. */
export const ROADMAP_LIME_CAPS_STAY = false;
export const CAP = { lift: 0.3 } as const;
/** Where an invitation ends its travel: at its tower's cap, on the new tower's first notch. */
export const CAP_Z = round(SLAB + SEED * (NOTCH + CAP.lift));

/** Step 4: the plan, three lime steps climbing the weakest column towards the target outline. */
const RAMP_STEP = ((TARGET - REVIEWED[WEAKEST]!) * NOTCH) / 3;
export const RAMP = [0.9, 0.75, 0.6].map((f, i) => ({ r: round(COLUMN.r * f), z: round(SLAB + REVIEWED[WEAKEST]! * NOTCH + i * RAMP_STEP), h: round(RAMP_STEP) }));
export const RAMP_DROP = 40;

/** The billboards (the towers' names, the tiers' names, the dots on the line): plain text in px, before
 *  the counter-scale that keeps their size on screen steady as the camera moves (billScaleAt). A name
 *  sits `gap` px above its anchor, `lift` units over its tower's top. `line` is the text's line box. */
export const LABEL = { font: 12, line: 15, gap: 6 } as const;
/** A tier's name, centred over its plate's back edge (the side at `edge` degrees, facing away at the
 *  closing yaw), lifted `lift` units straight up from the middle of that edge, clear of the towers either
 *  side of it. `track` is its letter-spacing (em). */
export const TIER_LABEL = { edge: 210, lift: [100, 100, 140], track: 0.08 } as const;
export const DOT = 10;

/** Step 5: three tiers in time, rising to the right: the Benchmark and Midline as outlines, the Endline
 *  solid. They rise a little past their place and settle in the closing step. */
export const TIER = { x: 240, z: 260 } as const;
export const TIER_RISE = 1.02;
/** The lime line through the weakest column of all three tiers: through the middle of each (they lie on
 *  one straight line, as the column grows by the same step each checkpoint), from the base slab's top
 *  to the top of the Endline's column, just in front of the plates' front edges, so it never enters a
 *  plate and nothing of a tier stands in front of it. */
export const THREAD = (() => {
  const w = WEAKEST;
  const slope = (2 * TIER.x) / (2 * TIER.z + ((ENDLINE[w]! - REVIEWED[w]!) * NOTCH) / 2);
  const x0 = -((REVIEWED[w]! * NOTCH) / 2) * slope;
  const x1 = 2 * TIER.x + ((ENDLINE[w]! * NOTCH) / 2) * slope;
  const dz = 2 * TIER.z + ENDLINE[w]! * NOTCH;
  const foot = slabAt(w);
  return { x: round(foot.x + x0), y: round(apothem(R) + 3), z: SLAB, length: round(Math.hypot(x1 - x0, dz)), angle: round((Math.atan2(x1 - x0, dz) * 180) / Math.PI), slope };
})();

/** The camera: pan (units, on screen), dolly (units, towards the viewer), tilt (degrees from looking
 *  straight down) and yaw (degrees). */
export type Camera = { x: number; y: number; z: number; tilt: number; yaw: number };
/** One pose per block: 1 to 5 the steps, 6 the closing (the final frame, in the CSS). The object
 *  keeps clear of the side the block's text is on. PROFILE is the profile phase: straight down, unturned. */
export const POSES: readonly Camera[] = [
  { x: 250, y: 0, z: -290, tilt: 40, yaw: -8 },
  { x: -40, y: 0, z: 420, tilt: 54, yaw: 6 },
  { x: 80, y: 40, z: 700, tilt: 54, yaw: 24 },
  { x: -20, y: 50, z: 700, tilt: 58, yaw: 40 },
  { x: -80, y: 275, z: -800, tilt: 64, yaw: 38 },
  { x: -300, y: 290, z: -800, tilt: 68, yaw: 30 },
];
export const FINAL = POSES[POSES.length - 1]!;
/** The final frame on its own (no text beside it, without motion or on small screens): centred in its box. */
export const CENTRED: Camera = { ...FINAL, x: -236, y: 260 };

/** The same poses in portrait, where the scene has the stage's top to itself (stage.ts): each moved to the
 *  middle of a narrower box. Tilt, yaw and distance are the wide ones', so the model is seen as it is there. */
export const PORTRAIT_BOX = { width: 620, height: 550 } as const;
const PORTRAIT_PANS: readonly Point[] = [
  { x: -4, y: 8 },
  { x: 6, y: 16 },
  { x: 18, y: 44 },
  { x: 15, y: 46 },
  { x: -248, y: 312 },
  { x: -271, y: 330 },
];
export const PORTRAIT_POSES: readonly Camera[] = POSES.map((pose, i) => ({ ...pose, ...PORTRAIT_PANS[i]! }));

/** The profile phase's camera: straight down, unturned (the closing yaw), the base's top at its true size,
 *  a little left of centre so the dimension's block can stand right beside the chart. */
export const PROFILE: Camera = { x: -150, y: 0, z: -SLAB, tilt: 0, yaw: FINAL.yaw };
/** In portrait: in the middle, and near enough for the chart to fill the box's height. */
export const PORTRAIT_PROFILE: Camera = { ...PROFILE, x: 0, z: 190 };
export const VIEWS = {
  side: { box: BOX, poses: POSES, profile: PROFILE },
  portrait: { box: PORTRAIT_BOX, poses: PORTRAIT_POSES, profile: PORTRAIT_PROFILE },
} as const;
/** The block beside the chart in the profile phase: px from the chart's right edge, and its widest. */
export const BESIDE = { gap: 48, width: 380 } as const;

/** Timeline units. The six blocks of the story have STEP units each; then the model flattens into the
 *  profile chart (FLAT units), each of the six dimensions has DIMENSION_STEP units (about a screen each)
 *  and the profile's own block holds for PROFILE_HOLD. */
export const STEP = 4;
/** The story's blocks (five steps and the closing), each with a camera pose. */
export const STORY = 6;
export const FLAT = 4.5;
export const DIMENSION_STEP = 4.4;
export const PROFILE_HOLD = 4.4;
export const BLOCKS = STORY + 6 + 1;
export const BLOCK_AT: readonly number[] = [
  ...Array.from({ length: STORY }, (_, i) => i * STEP),
  ...Array.from({ length: BLOCKS - STORY }, (_, i) => STORY * STEP + FLAT + i * DIMENSION_STEP),
];
export const TOTAL = BLOCK_AT[BLOCKS - 1]! + PROFILE_HOLD;
export const stepStart = (block: number) => BLOCK_AT[block - 1]!;
/** Every camera move of the story: from `lead` before a block starts to `tail` after it. */
export const CAMERA = { lead: 1.6, tail: 1.2 } as const;
/** The text: the last block fades out (`out` before the next starts) before the next fades in (`in`
 *  after), on the other side. Into the profile, the closing block leaves as the model flattens. */
export const FADE = { out: 0.9, in: 0.9, duration: 0.5 } as const;
/** Into the profile: the closing block leaves as the model flattens; then each block holds, calm, for
 *  most of its segment, with soft cross-fades between. */
export const HOLD_FADE = { out: 0.8, in: 0.1, duration: 0.6 } as const;
export const fadeInto = (block: number) => (block <= STORY ? FADE : block === STORY + 1 ? { out: FLAT - 0.3, in: 0.1, duration: 0.6 } : HOLD_FADE);
/** In portrait the closing block's three parts take turns: when part i (from 0) shows. */
export const PART_FADE = 0.25;
export const partAt = (i: number) => stepStart(STORY) + FADE.in + (i * (STEP - FADE.in + 0.3)) / 3;
export const SIDES: readonly ("left" | "right")[] = ["left", "right", "left", "right", "left", "right", ...Array<"right">(BLOCKS - STORY).fill("right")];

/** The eases GSAP uses (sine.inOut for every camera and tier move: TURN_EASE in roadmap-motion.tsx). */
const clamp = (t: number) => Math.min(1, Math.max(0, t));
export const sineInOut = (t: number) => (1 - Math.cos(Math.PI * clamp(t))) / 2;
export const EASES = {
  "sine.inOut": sineInOut,
  "power2.out": (t: number) => 1 - (1 - clamp(t)) ** 2,
  "power2.in": (t: number) => clamp(t) ** 2,
  "power2.inOut": (t: number) => (clamp(t) < 0.5 ? 2 * clamp(t) ** 2 : 1 - 2 * (1 - clamp(t)) ** 2),
  none: clamp,
} as const;
export type Ease = keyof typeof EASES;
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
export type Tween = { at: number; duration: number; to: number; ease: Ease };
/** A value moved by tweens one after another (each from where the last left it). */
export function tweened(from: number, tweens: readonly Tween[], t: number): number {
  let v = from;
  for (const w of tweens) {
    if (t <= w.at) break;
    v = lerp(v, w.to, EASES[w.ease]((t - w.at) / w.duration));
  }
  return v;
}

/** When each part of the story plays (timeline units), shared by the motion and the footprint. */
const s = stepStart;
const AFTER = STORY * STEP;
export const TIMES = {
  // Step 1, strictly in order: the centre, then cells 1 to 6 clockwise, one after another; each cell's
  // invitation lands within its own slot (`after` its cell starts), before the next cell starts.
  cellsRise: { at: 0.1, each: 0.32, duration: 0.24 },
  tagsLand: { after: 0.1, duration: 0.2 },
  centreTagOut: { at: s(2) - 1, duration: 0.5 },
  baseGrows: { at: s(2) - 1, duration: 1.2 },
  // The numbered cells travel to the base's corners in the framework's order (dimension d after d - 1).
  cellsTravel: { at: s(2) - 0.7, each: 0.3, duration: 0.8 },
  columnsGrow: { duration: 0.6 },
  // On arrival the number shows above the new tower; it fades out, and only then the name fades in.
  labelNumber: { duration: 0.15 },
  labelName: { delay: 0.25, duration: 0.3 },
  // The lime caps ease to the towers' own top tone as the review starts (unless ROADMAP_LIME_CAPS_STAY).
  capsNeutral: { at: s(3) - 0.3, duration: 0.6 },
  slabsClip: { at: s(2) + 2, each: 0.2, duration: 0.4 },
  flagDrops: { at: s(2) + 3, duration: 0.6 },
  // The review plays out before the camera leaves (stepStart(4) - CAMERA.lead).
  accept: { at: s(3) + 0.4, each: 0.25, duration: 0.4 },
  weak: { at: s(3) + 1.3, duration: 0.5 },
  more: { at: s(3) + 1.5, duration: 0.9 },
  override: { at: s(3) + 1.7, duration: 0.5 },
  dim: { at: s(4) + 0.4, duration: 0.6 },
  target: { at: s(4) + 0.9, duration: 0.5 },
  ramp: { at: s(4) + 1.4, each: 0.5, duration: 0.45 },
  undim: { at: s(5) + 0.2, duration: 0.5 },
  // The Endline is tidied as it rises: the flag, the slip and the dashed slab go (they belong to steps 3 and 4).
  tidy: { at: s(5) + 0.2, duration: 0.5 },
  grow: { at: s(5) + 0.4, duration: 0.8 },
  // The outlines appear only once the venture has lifted clear of them (no two faces in one plane).
  ghosts: { at: s(5) + 1.4, duration: 0.6 },
  rise: { at: s(5) + 0.9, duration: 1.1 },
  thread: { at: s(5) + 2.6, duration: 0.9 },
  // Each tier's name appears with its tier, once the venture has risen clear of it: the Benchmark, the
  // Midline, then the Endline as it arrives.
  // The six names fade as the tiers' names arrive (the same words are in the page text), and stay hidden.
  namesOut: { at: s(5) + 1.8, duration: 0.5 },
  notes: [
    { at: s(5) + 2.0, duration: 0.3 },
    { at: s(5) + 2.1, duration: 0.3 },
    { at: s(5) + 2.2, duration: 0.3 },
  ],
  settle: { at: s(6) + 0.3, duration: 1.2 },
  dots: { at: s(6) + 1.5, duration: 0.4 },
  // The profile: the annotations go, the venture comes back down, the camera looks straight down, the
  // towers sink into the base, and the chart takes over from the flat hexagon.
  annotationsOut: { at: AFTER + 0.2, duration: 0.6 },
  back: { at: AFTER + 0.5, duration: 2.2 },
  flatten: { at: AFTER + 0.5, duration: 2.6 },
  collapse: { at: AFTER + 0.8, duration: 1.4 },
  chartIn: { at: AFTER + 3, duration: 1 },
  baseOut: { at: AFTER + 3.6, duration: 0.6 },
} as const;

/** Step 1's order: slot 0 is the centre, slot k (1 to 6) the cell numbered k. */
export const revealAt = (slot: number) => TIMES.cellsRise.at + slot * TIMES.cellsRise.each;
/** The slot of outer cell j (CELLS[j + 1]): its number. */
export const slotOf = (j: number) => dimensionOf(j) + 1;

/** The camera at time t, as the timeline moves it. */
export function cameraAt(t: number): Camera {
  let pose = POSES[0]!;
  const moves = [
    ...POSES.slice(1).map((next, i) => ({ from: stepStart(i + 2) - CAMERA.lead, duration: CAMERA.lead + CAMERA.tail, next })),
    { from: TIMES.flatten.at, duration: TIMES.flatten.duration, next: PROFILE },
  ];
  for (const { from, duration, next } of moves) {
    if (t <= from) break;
    const k = sineInOut((t - from) / duration);
    if (k < 1) return { x: lerp(pose.x, next.x, k), y: lerp(pose.y, next.y, k), z: lerp(pose.z, next.z, k), tilt: lerp(pose.tilt, next.tilt, k), yaw: lerp(pose.yaw, next.yaw, k) };
    pose = next;
  }
  return pose;
}

/** A block's text opacity at time t (linear fades, as the timeline's). */
export function textOpacity(block: number, t: number): number {
  const into = fadeInto(block);
  const fadeIn = block === 1 ? 1 : clamp((t - stepStart(block) - into.in) / into.duration);
  if (block === BLOCKS) return fadeIn;
  const next = fadeInto(block + 1);
  return Math.min(fadeIn, 1 - clamp((t - (stepStart(block + 1) - next.out)) / next.duration));
}

/** The column heights in notches, tween by tween: each from its arrival; the review; the plan; the collapse. */
export const COLLAPSED = 0.05;
export const arrivalOf = (i: number) => TIMES.cellsTravel.at + dimensionOf(i) * TIMES.cellsTravel.each + TIMES.cellsTravel.duration;
export function heightTweens(i: number): Tween[] {
  const list: Tween[] = [{ at: arrivalOf(i), duration: TIMES.columnsGrow.duration, to: ANSWERED[i]!, ease: "power2.out" }];
  if (i === WEAKEST) list.push({ at: TIMES.weak.at + 0.2, duration: TIMES.weak.duration, to: REVIEWED[i]!, ease: "power2.inOut" });
  if (i === OVERRIDDEN) list.push({ at: TIMES.override.at, duration: TIMES.override.duration, to: REVIEWED[i]!, ease: "power2.inOut" });
  if (i === WEAKEST) list.push({ at: TIMES.grow.at, duration: TIMES.grow.duration, to: ENDLINE[i]!, ease: "power2.inOut" });
  list.push({ at: TIMES.collapse.at, duration: TIMES.collapse.duration, to: COLLAPSED, ease: "power2.in" });
  return list;
}
export const heightAt = (i: number, t: number) => tweened(SEED, heightTweens(i), t);

/** Where the Midline tier (k = 1) or the Endline tier (k = 2) is at time t: it rises a little past its
 *  place, settles, and (the Endline, the venture itself) comes back down for the profile. */
export function tierAt(k: 1 | 2, t: number): Point3 {
  const up = sineInOut((t - TIMES.rise.at) / TIMES.rise.duration);
  const down = sineInOut((t - TIMES.settle.at) / TIMES.settle.duration);
  const back = k === 2 ? 1 - sineInOut((t - TIMES.back.at) / TIMES.back.duration) : 1;
  return { x: k * TIER.x * up * back, y: 0, z: k * TIER.z * up * lerp(TIER_RISE, 1, down) * back };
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

/** The profile chart (ProfileChart in visuals.tsx): its box and its outer ring's corner radius, in its own
 *  units. In the profile phase the base's top, seen straight down, is that ring exactly. */
export const CHART = { box: 300, ring: 106 } as const;
/** The chart's box in units, and its centre, from the scene's centre, in the profile pose. */
export const chartBox = (profile: Camera = PROFILE) => {
  const scale = PERSPECTIVE / (PERSPECTIVE - SLAB - profile.z);
  return { size: round((R * scale * CHART.box) / CHART.ring), x: round(profile.x * scale), y: round(profile.y * scale) };
};

const until = (t: number, w: { at: number; duration: number }) => t <= w.at + w.duration;

/**
 * Every point the drawing can reach while it is shown at time t, at its furthest along its move (so the
 * footprint is never smaller than what is drawn). The footprint test projects these at every sample.
 */
export function reachAt(t: number): Point3[] {
  const points: Point3[] = [];
  const add = (list: Point3[]) => points.push(...list);
  const T = TIMES;
  const top = tierAt(2, t);
  const risen = revealAt(6) + T.tagsLand.after + T.tagsLand.duration;
  // The cohort and its invitations, and each cell on its way to its corner (one tween moves and shrinks it).
  if (t <= T.cellsTravel.at + 5 * T.cellsTravel.each + T.cellsTravel.duration)
    DIMENSIONS.forEach((j) => {
      add(prism(CELLS[j + 1]!, CELL_R, t <= risen ? -CELL_RISE : 0, SLAB + (t <= risen ? TAG.drop : TAG.lift)));
      if (t >= T.cellsTravel.at) add(prism(columnAt(j), COLUMN.r, SLAB, 2 * SLAB));
    });
  // The base (the centre cell grows into it), from rising out of the ground to the top tier and back.
  if (until(t, T.baseOut)) add(prism({ x: 0, y: 0 }, R, t <= risen ? -CELL_RISE : 0, SLAB + (t < T.centreTagOut.at ? TAG.drop : 0), top));
  const shown = (w: { at: number }) => t >= w.at && until(t, T.annotationsOut);
  if (t >= arrivalOf(columnOf(0)) && until(t, T.collapse)) for (const i of DIMENSIONS) add(prism(columnAt(i), COLUMN.r, SLAB, SLAB + TALLEST * NOTCH, top));
  if (shown(T.slabsClip))
    for (const i of DIMENSIONS) add(panel({ x: slabAt(i).x, y: slabAt(i).y + EVIDENCE.slide }, EVIDENCE.width, SLAB + EVIDENCE.lift, SLAB + EVIDENCE.lift + EVIDENCE.height, top));
  if (between(t, T.more.at, T.more.at + T.more.duration)) {
    const m = slabAt(MORE);
    add(panel({ x: m.x, y: m.y + EVIDENCE.floatY }, EVIDENCE.height + EVIDENCE.width, SLAB + EVIDENCE.lift, SLAB + EVIDENCE.floatZ + EVIDENCE.height + EVIDENCE.width, top));
  }
  if (shown(T.flagDrops)) add(panel(FLAG, FLAG.width * 2, SLAB, SLAB + FLAG.height + FLAG.drop, top));
  if (shown(T.override)) add(panel(slipAt(), SLIP.width * 2, SLAB, SLAB + SLIP.lift + SLIP.height + SLIP.drop, top));
  if (between(t, T.target.at, T.grow.at + T.grow.duration)) add(prism(columnAt(WEAKEST), COLUMN.r + 4, SLAB, SLAB + TARGET * NOTCH + RAMP_DROP, top));
  if (shown(T.ghosts)) {
    add(prism({ x: 0, y: 0 }, R, 0, SLAB + TALLEST * NOTCH));
    add(prism({ x: 0, y: 0 }, R, 0, SLAB + TALLEST * NOTCH, tierAt(1, t)));
  }
  if (shown(T.thread)) {
    const rad = (THREAD.angle * Math.PI) / 180;
    add([THREAD, { x: THREAD.x + THREAD.length * Math.sin(rad), y: THREAD.y, z: THREAD.z + THREAD.length * Math.cos(rad) }]);
  }
  // The chart, from when it fades in: its whole box (names included), where it sits in the profile pose.
  if (t >= T.chartIn.at) {
    const { size } = chartBox();
    const a = size / 2 / (PERSPECTIVE / (PERSPECTIVE - SLAB - PROFILE.z));
    const turn = rad(-PROFILE.yaw);
    for (const [dx, dy] of [[-a, -a], [a, -a], [a, a], [-a, a]] as const)
      points.push({ x: dx * Math.cos(turn) - dy * Math.sin(turn), y: dx * Math.sin(turn) + dy * Math.cos(turn), z: SLAB });
  }
  return points;
}

/** The tiers' offsets: the Benchmark (0) stays; the Midline (1) and the Endline (2) rise. */
const tierOffset = (k: number, t: number): Point3 => (k === 0 ? NONE : tierAt(k as 1 | 2, t));
const plus = (p: Point, z: number, o: Point3): Point3 => ({ x: p.x + o.x, y: p.y + o.y, z: z + o.z });
const fade = (t: number, at: number, duration: number) => clamp((t - at) / duration);

/** A tower's name (or its number, before it opens out): one rule for all six. It is centred over its tower's
 *  top and its line box stands NAME_GAP px on screen above the highest point of the tower's drawing, the
 *  same through every camera move (the billboards keep their size). The anchor is the top face's centre,
 *  following the tower as it grows or steps down; in step 4 the weakest tower's top is its dashed target
 *  (the ramp ends at the target's top), so its name rises with the target as it appears. */
export const NAME_GAP = 14;
const TARGET_R = COLUMN.r + 4;
const targetShown = (i: number, t: number) => i === WEAKEST && t >= TIMES.target.at && t <= TIMES.grow.at + TIMES.grow.duration;
/** The pose of the step-4 hold, where the target shows (its wider rim is taken up by the anchor, below). */
const TARGET_POSE = 3;
/** The top face's reach above its centre on screen (scene units), from a rim of radius r at height z. */
function reach(i: number, r: number, z: number, camera: Camera, o: Point3 = NONE) {
  const c = columnAt(i);
  const centre = project({ x: c.x + o.x, y: c.y + o.y, z: z + o.z }, camera);
  return { centre, reach: Math.max(...hexCorners(r).map((p) => centre.y - project({ x: c.x + p.x + o.x, y: c.y + p.y + o.y, z: z + o.z }, camera).y)) };
}
/** How much higher (notches) the weakest tower's anchor stands while its target shows: the target's rim is
 *  wider than the tower's, so its back edge reaches higher on screen; in the step-4 pose that reach is taken
 *  up by lifting the anchor, so the name keeps the same gap over the target as the others over their tops. */
export const TARGET_LIFT = (() => {
  const camera = POSES[TARGET_POSE]!;
  const z = SLAB + TARGET * NOTCH;
  const wide = reach(WEAKEST, TARGET_R, z, camera);
  const narrow = reach(WEAKEST, COLUMN.r, z, camera);
  const up = narrow.centre.y - project({ ...columnAt(WEAKEST), z: z + NOTCH }, camera).y;
  return round((wide.reach - narrow.reach) / up);
})();
/** The anchor's height in notches, as tweens: the tower's heights, and the weakest's target as it appears. */
export function topTweens(i: number): Tween[] {
  const list = heightTweens(i);
  if (i !== WEAKEST) return list;
  const n = list.findIndex((w) => w.at > TIMES.target.at);
  const target: Tween = { at: TIMES.target.at, duration: TIMES.target.duration, to: TARGET + TARGET_LIFT, ease: "power2.inOut" };
  return [...list.slice(0, n), target, ...list.slice(n)];
}
/** A tower's label anchor: its top face's centre (the target's, lifted by its wider rim, while it shows). */
export const towerAnchor = (i: number, t: number): Point3 => plus(columnAt(i), SLAB + tweened(SEED, topTweens(i), t) * NOTCH, tierAt(2, t));
/** The top of the tower's drawing at time t: its height (or the target's) and its rim. */
export const towerTop = (i: number, t: number) =>
  targetShown(i, t) ? { z: SLAB + TARGET * NOTCH, r: TARGET_R } : { z: SLAB + heightAt(i, t) * NOTCH, r: COLUMN.r };
/** How far up a name's line box stands from its anchor, in the billboard's own px: the top face's reach on
 *  screen (units, times the stage's unit) plus NAME_GAP, over the billboard's scale on screen. */
export type Rise = { units: number; px: number };
function riseFor(i: number, camera: Camera, scale: number, t: number): Rise {
  const top = { z: SLAB + heightAt(i, t) * NOTCH, r: COLUMN.r };
  const { centre, reach: r } = reach(i, top.r, top.z, camera, tierAt(2, t));
  const f = centre.scale * scale;
  return { units: round(r / f), px: round(NAME_GAP / f) };
}
/** The rise as the timeline tweens it: set for step 1's pose, then eased with each camera move (and step 5's
 *  rise), as the billboards' scale is. */
export function riseTweens(i: number): { from: Rise; tweens: (Omit<Tween, "to"> & { to: Rise })[] } {
  const bill = `tower-${i}` as Bill;
  const from = riseFor(i, POSES[0]!, billScale(bill, 0), arrivalOf(i));
  const tweens: (Omit<Tween, "to"> & { to: Rise })[] = [];
  for (let block = 2; block <= STORY; block++)
    tweens.push({ at: stepStart(block) - CAMERA.lead, duration: CAMERA.lead + CAMERA.tail, ease: "sine.inOut", to: riseFor(i, POSES[block - 1]!, billScale(bill, block - 1), stepStart(block) + CAMERA.tail) });
  tweens.push({ at: RISE_HOLD.from, duration: RISE_HOLD.to - RISE_HOLD.from, ease: "sine.inOut", to: riseFor(i, POSES[RISE_POSE]!, billRisen(bill), RISE_HOLD.to) });
  tweens.sort((a, b) => a.at - b.at);
  return { from, tweens };
}
/** A name's rise at time t, in the billboard's px, for a stage whose unit is `unit` px. */
export function riseAt(i: number, t: number, unit: number): number {
  const { from, tweens } = riseTweens(i);
  const value = (r: Rise) => r.units * unit + r.px;
  return tweened(value(from), tweens.map((w) => ({ ...w, to: value(w.to) })), t);
}
/** The tower's number and name at time t (opacity): the number fades out completely before the name fades
 *  in, so the two never show at once; the name fades out in step 5, as the tiers' names arrive. */
export function towerLabel(i: number, t: number) {
  const a = arrivalOf(i);
  const swap = a + TIMES.labelName.delay;
  const d = TIMES.labelName.duration;
  const out = 1 - fade(t, TIMES.namesOut.at, TIMES.namesOut.duration);
  return { number: Math.min(fade(t, a, TIMES.labelNumber.duration), 1 - fade(t, swap, d)), name: Math.min(fade(t, swap + d, d), out) };
}
/** A tier's name: over the middle of its plate's back edge, at the plate's top, riding its tier. */
export const noteAnchor = (k: number, t: number): Point3 =>
  plus(polar(TIER_LABEL.edge, apothem(R)), SLAB + TIER_LABEL.lift[k]!, tierOffset(k, t));
export const noteOpacity = (k: number, t: number) =>
  Math.min(fade(t, TIMES.notes[k]!.at, TIMES.notes[k]!.duration), 1 - fade(t, TIMES.annotationsOut.at, TIMES.annotationsOut.duration));
/** Where the lime line meets tier k's weakest column (at the column's middle height). */
export const dotAnchor = (k: number, t: number): Point3 => {
  const profile = [REVIEWED, MIDLINE, ENDLINE][k]!;
  return plus({ x: slabAt(WEAKEST).x, y: THREAD.y }, SLAB + (profile[WEAKEST]! * NOTCH) / 2, tierOffset(k, t));
};
export const dotOpacity = (t: number) => Math.min(fade(t, TIMES.dots.at, TIMES.dots.duration), 1 - fade(t, TIMES.annotationsOut.at, TIMES.annotationsOut.duration));
/** The vertex of dimension d on the chart: highlighted while its block shows. */
export const vertexOpacity = (d: number, t: number) => textOpacity(STORY + 1 + d, t);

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

/** Every billboard, by its name in the markup (data-rp-bill): the six towers' names, the three tiers'
 *  notes, the three dots on the line. */
export const BILLS = [...DIMENSIONS.map((i) => `tower-${i}`), "note-0", "note-1", "note-2", "dot-0", "dot-1", "dot-2"] as const;
export type Bill = (typeof BILLS)[number];
const anchorOf = (bill: Bill, t: number): Point3 => {
  const [kind, n] = bill.split("-") as [string, string];
  return kind === "tower" ? towerAnchor(Number(n), t) : kind === "note" ? noteAnchor(Number(n), t) : dotAnchor(Number(n), t);
};
/** How big the billboards are on screen in each pose, at the least (1 = their CSS size): a touch over, so
 *  they keep at least their CSS size through every camera move too. */
export const BILL_SIZE = [1.05, 1.05, 1.05, 1.05, 1.05, 1.05] as const;
/** Step 5's hold, as the venture rises: the billboards' scale eases from the start of the hold to the end of
 *  the rise (RISE_HOLD), so they keep their size on screen as the Endline lifts towards the camera. */
const RISE_POSE = 4;
export const RISE_HOLD = { from: stepStart(RISE_POSE + 1) + CAMERA.tail, to: TIMES.rise.at + TIMES.rise.duration } as const;
/** A billboard's scale in each pose: its size over the perspective's enlargement of its anchor, at the
 *  moment of the pose's hold where that is least (so it is never smaller than its CSS size there, even as
 *  the towers grow); step 5's at the start of its hold, before the rise. The profile pose keeps the last. */
export function billScale(bill: Bill, pose: number): number {
  const from = pose === 0 ? 0 : stepStart(pose + 1) + CAMERA.tail;
  const to = pose === RISE_POSE ? from : pose < STORY - 1 ? stepStart(pose + 2) - CAMERA.lead : STORY * STEP;
  let least = Infinity;
  for (let k = 0; k <= 16; k++) least = Math.min(least, project(anchorOf(bill, from + ((to - from) * k) / 16), POSES[pose]!).scale);
  return round(BILL_SIZE[pose]! / least);
}
/** A billboard's scale at the end of step 5's hold, the venture risen. */
export const billRisen = (bill: Bill) => round(BILL_SIZE[RISE_POSE]! / project(anchorOf(bill, RISE_HOLD.to), POSES[RISE_POSE]!).scale);
/** A billboard's scale at time t, eased with the story's camera and the rise (as the timeline tweens it). */
export function billScaleAt(bill: Bill, t: number): number {
  let value = billScale(bill, 0);
  for (let block = 2; block <= STORY; block++) {
    const from = stepStart(block) - CAMERA.lead;
    if (block === RISE_POSE + 2 && t > RISE_HOLD.from) value = lerp(value, billRisen(bill), sineInOut((t - RISE_HOLD.from) / (RISE_HOLD.to - RISE_HOLD.from)));
    if (t <= from) break;
    value = lerp(value, billScale(bill, block - 1), sineInOut((t - from) / (CAMERA.lead + CAMERA.tail)));
  }
  return value;
}

/** Step 3's key frame: the review done, just before the camera leaves. */
export const REVIEW_KEY = stepStart(4) - CAMERA.lead;
/** The evidence on the towers during the review, as quads in object space: the six slabs as clipped (the
 *  one sent back too, before it floats away) and the slip. */
export function reviewQuads(): { id: string; points: Point3[]; at: Point }[] {
  const quads = DIMENSIONS.map((i) => {
    const p = slabAt(i);
    const z0 = SLAB + EVIDENCE.lift;
    return { id: `slab${i}`, at: columnAt(i), points: panel(p, EVIDENCE.width, z0, z0 + EVIDENCE.height) };
  });
  const c = slipAt();
  const along = polar(60 * SLIP.side, SLIP.width / 2);
  const z0 = SLAB + SLIP.lift;
  const slip = [-1, 1].flatMap((k) => [z0, z0 + SLIP.height].map((z) => ({ x: c.x + k * along.x, y: c.y + k * along.y, z })));
  return [...quads, { id: "slip", at: columnAt(OVERRIDDEN), points: slip }];
}
/** A tower at the review's key frame, as points in object space. */
export const towerPoints = (i: number) => prism(columnAt(i), COLUMN.r, SLAB, SLAB + heightAt(i, REVIEW_KEY) * NOTCH);
/** How near the camera a point is (larger is nearer). */
export function depth(p: Point3, camera: Camera): number {
  const y = p.x * Math.sin(rad(camera.yaw)) + p.y * Math.cos(rad(camera.yaw));
  return y * Math.sin(rad(camera.tilt)) + p.z * Math.cos(rad(camera.tilt)) + camera.z;
}
/** Whether two convex polygons overlap (separating axes). */
export function polygonsMeet(a: readonly Point[], b: readonly Point[]): boolean {
  const axes: Point[] = [];
  for (const poly of [a, b]) poly.forEach((p, i) => { const q = poly[(i + 1) % poly.length]!; axes.push({ x: -(q.y - p.y), y: q.x - p.x }); });
  return axes.every((ax) => {
    const pa = a.map((p) => p.x * ax.x + p.y * ax.y);
    const pb = b.map((p) => p.x * ax.x + p.y * ax.y);
    return Math.max(...pa) > Math.min(...pb) + 0.5 && Math.max(...pb) > Math.min(...pa) + 0.5;
  });
}
/** The evidence a nearer tower covers at the review's key frame (none should be). */
export function hiddenEvidence(camera: Camera = POSES[2]!): string[] {
  const flat = (pts: Point3[]) => hull(pts.map((p) => project(p, camera)));
  const out: string[] = [];
  for (const q of reviewQuads()) {
    const near = Math.min(...q.points.map((p) => depth(p, camera)));
    for (const i of DIMENSIONS) {
      const tower = towerPoints(i);
      const own = columnAt(i).x === q.at.x && columnAt(i).y === q.at.y;
      if (own) continue;
      if (Math.max(...tower.map((p) => depth(p, camera))) <= near) continue;
      if (polygonsMeet(flat(q.points), flat(tower))) out.push(`${q.id} behind tower ${i}`);
    }
  }
  return out;
}
