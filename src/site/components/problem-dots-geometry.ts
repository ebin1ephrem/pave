/**
 * Pure geometry for the problem section's cloud of dots (src/site/components/problem-dots.tsx, drawn by
 * src/site/motion/problem-dots-loop.ts). No DOM and no canvas, so all of it can be tested on its own.
 * How the same dots come from the climb and go on to the roadmap is in dot-bridge-geometry.ts.
 *
 * Everything follows from one number, the progress: 0 to 3, one unit per beat. Each beat has a scene; at
 * the boundaries (1 and 2) every dot is in the haze. Everything "random" comes from a seeded generator.
 *
 * Space: x right, y up, z towards the viewer, about one unit from the middle to the edge of a shape.
 */

export type Vec3 = readonly [number, number, number];
export type Point = { x: number; y: number };

const clamp = (n: number) => Math.min(1, Math.max(0, n));
const smooth = (n: number) => clamp(n) ** 2 * (3 - 2 * clamp(n));
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const rad = (d: number) => (d * Math.PI) / 180;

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

export const SEED = 11;
export const BEATS = 3;
/** On touch and small screens, 60% as many. */
export const COUNT = { wide: 2400, small: 1440 } as const;
export const SMALL_WIDTH = 768;
export const dotCount = (windowWidth: number, touch = false) => (touch || windowWidth < SMALL_WIDTH ? COUNT.small : COUNT.wide);

/** How finely each shape is dotted, for the two counts. */
const FINE = {
  [COUNT.wide]: { sector: 360, line: 34, ground: 1150, ring: 24, storey: 0.07, rows: 11, perRow: 18, edge: 0.035 },
  [COUNT.small]: { sector: 216, line: 26, ground: 690, ring: 18, storey: 0.09, rows: 9, perRow: 12, edge: 0.045 },
} as const;
export type Count = keyof typeof FINE;

const corner = (i: number): readonly [number, number] => [Math.cos(rad(60 * i)), Math.sin(rad(60 * i))];

// Scene 1: a flat hexagon in six sectors ---------------------------------------------------------------

/** How full each sector is, in order round the hexagon: three full, and no two sparse ones side by side. */
export const SECTORS = [1, 0.55, 1, 0.3, 1, 0.12] as const;
export const sectorDots = (count: Count) => SECTORS.map((d) => Math.round(d * FINE[count].sector));

export function hexagonScene(count: Count): Vec3[] {
  const { line } = FINE[count];
  const dots: Vec3[] = [];
  // Evenly spread points in each triangle; a sparse sector has the first few of the same series, so it is
  // thin all over and not half empty.
  sectorDots(count).forEach((n, s) => {
    const [ax, az] = corner(s);
    const [bx, bz] = corner(s + 1);
    for (let i = 1; i <= n; i++) {
      let u = (i * 0.754877666) % 1;
      let v = (i * 0.569840291) % 1;
      if (u + v > 1) [u, v] = [1 - u, 1 - v];
      // Kept a little off the lines, so those stay readable.
      [u, v] = [0.035 + u * 0.895, 0.035 + v * 0.895];
      dots.push([ax * u + bx * v, 0, az * u + bz * v]);
    }
  });
  const row = (from: readonly [number, number], to: readonly [number, number], n: number) => {
    for (let i = 0; i < n; i++) dots.push([mix(from[0], to[0], i / n), 0, mix(from[1], to[1], i / n)]);
  };
  for (let s = 0; s < 6; s++) row(corner(s), corner(s + 1), line);
  for (let s = 0; s < 3; s++) row(corner(s), corner(s + 3), line * 2);
  return dots;
}

// Scene 2: three towers on uneven ground -----------------------------------------------------------------

export const TOWERS = [
  { x: -0.6, z: 0.22, height: 0.5 },
  { x: 0.02, z: -0.3, height: 1.12 },
  { x: 0.62, z: 0.26, height: 0.8 },
] as const;
export const TOWER_R = 0.2;
export const GROUND = { r: 1.12, bump: 0.2, cell: 0.42 } as const;

const knots = (() => {
  const r = prng(SEED + 1);
  return Array.from({ length: 144 }, () => r() * 2 - 1);
})();
/** The ground's height: smooth value noise over a seeded grid. */
export function groundAt(x: number, z: number): number {
  const [gx, gz] = [x / GROUND.cell + 6, z / GROUND.cell + 6];
  const [ix, iz] = [Math.floor(gx), Math.floor(gz)];
  const at = (i: number, j: number) => knots[(((j % 12) + 12) % 12) * 12 + (((i % 12) + 12) % 12)]!;
  const [u, v] = [smooth(gx - ix), smooth(gz - iz)];
  return (GROUND.bump / 2) * mix(mix(at(ix, iz), at(ix + 1, iz), u), mix(at(ix, iz + 1), at(ix + 1, iz + 1), u), v);
}

export function towersScene(count: Count): Vec3[] {
  const { ground, ring, storey } = FINE[count];
  const dots: Vec3[] = [];
  // The ground, spread evenly over a disc, except under the towers.
  for (let i = 0; i < ground; i++) {
    const r = GROUND.r * Math.sqrt((i + 0.5) / ground);
    const x = r * Math.cos(i * 2.399963);
    const z = r * Math.sin(i * 2.399963);
    if (TOWERS.some((t) => Math.hypot(x - t.x, z - t.z) < TOWER_R * 0.95)) continue;
    dots.push([x, groundAt(x, z), z]);
  }
  for (const t of TOWERS) {
    const storeys = Math.round(t.height / storey);
    const top = groundAt(t.x, t.z) + t.height;
    // Rings from the ground up: the lowest follows the bumps, the highest is level.
    for (let k = 0; k <= storeys; k++) {
      for (let j = 0; j < ring; j++) {
        const side = Math.floor((j * 6) / ring);
        const along = (j * 6) / ring - side;
        const [ax, az] = corner(side);
        const [bx, bz] = corner(side + 1);
        const x = t.x + TOWER_R * mix(ax, bx, along);
        const z = t.z + TOWER_R * mix(az, bz, along);
        dots.push([x, mix(groundAt(x, z), top, k / storeys), z]);
      }
    }
    for (let j = 0; j < ring; j++) {
      const r = TOWER_R * 0.78 * Math.sqrt((j + 0.5) / ring);
      dots.push([t.x + r * Math.cos(j * 2.399963), top, t.z + r * Math.sin(j * 2.399963)]);
    }
  }
  return dots;
}

// Scene 3: a crooked pile of five sheets --------------------------------------------------------------------

export const SHEETS = 5;
export const SHEET = { width: 1.12, length: 1.5, gap: 0.25 } as const;
/** How far each sheet lies from straight: a shift (units) and a turn (degrees), seeded. */
export const SHEET_OFFSETS = (() => {
  const r = prng(SEED + 2);
  return Array.from({ length: SHEETS }, (_, i) => ({ x: (r() - 0.5) * 0.24, z: (r() - 0.5) * 0.2, turn: (i % 2 ? 1 : -1) * (3 + r() * 9) }));
})();

/** The sheets from the bottom up, each its outline and rows of dots like lines of writing. */
export function sheetsScene(count: Count): { dots: Vec3[]; sheet: number[] } {
  const { rows, perRow, edge } = FINE[count];
  const { width: w, length: l, gap } = SHEET;
  const flat: [number, number][] = [];
  const [across, down] = [Math.round(w / edge), Math.round(l / edge)];
  for (let i = 0; i < across; i++) flat.push([-w / 2 + (w * i) / across, -l / 2], [w / 2 - (w * i) / across, l / 2]);
  for (let i = 0; i < down; i++) flat.push([w / 2, -l / 2 + (l * i) / down], [-w / 2, l / 2 - (l * i) / down]);
  for (let j = 0; j < rows; j++) for (let i = 0; i < perRow; i++) flat.push([w * 0.82 * ((i + 0.5) / perRow - 0.5), l * 0.86 * ((j + 0.5) / rows - 0.5)]);
  const dots: Vec3[] = [];
  const sheet: number[] = [];
  SHEET_OFFSETS.forEach((o, s) => {
    const [c, n] = [Math.cos(rad(o.turn)), Math.sin(rad(o.turn))];
    for (const [x, z] of flat) {
      dots.push([o.x + x * c - z * n, s * gap, o.z + x * n + z * c]);
      sheet.push(s);
    }
  });
  return { dots, sheet };
}

// The cloud ---------------------------------------------------------------------------------------------

export interface Cloud {
  count: number;
  /** Three numbers per dot. */
  haze: Float32Array;
  targets: readonly [Float32Array, Float32Array, Float32Array];
  /** 1 where the scene uses the dot; the others stay in the haze. */
  used: readonly [Uint8Array, Uint8Array, Uint8Array];
  /** The sheet a dot belongs to in scene 3 (0 at the bottom), -1 for none. */
  sheet: Int8Array;
  /** When it sets off, 0 to 1. */
  stagger: Float32Array;
  /** Where it starts in its slow wobble, for x and y (radians). */
  phase: Float32Array;
}
/** Two dots in three are lime, the rest ink. */
export const isLime = (dot: number) => dot % 3 !== 0;

export function makeCloud(count: Count, seed = SEED): Cloud {
  const r = prng(seed);
  const shuffled = () => {
    const order = Array.from({ length: count }, (_, i) => i);
    for (let i = count - 1; i > 0; i--) {
      const j = Math.floor(r() * (i + 1));
      [order[i], order[j]] = [order[j]!, order[i]!];
    }
    return order;
  };
  const haze = new Float32Array(count * 3);
  const stagger = new Float32Array(count);
  const phase = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    // A flattened ball, emptier in the middle.
    const angle = r() * 2 * Math.PI;
    const up = r() * 2 - 1;
    const far = 0.55 + 0.45 * Math.sqrt(r());
    const level = Math.sqrt(1 - up * up);
    haze.set([HAZE.r * far * level * Math.cos(angle), HAZE.y + HAZE.h * far * up, HAZE.r * far * level * Math.sin(angle)], i * 3);
    stagger[i] = r();
    phase.set([r() * 2 * Math.PI, r() * 2 * Math.PI], i * 2);
  }
  const sheets = sheetsScene(count);
  const sheet = new Int8Array(count).fill(-1);
  const place = (dots: readonly Vec3[], mark?: (dot: number, i: number) => void) => {
    const target = Float32Array.from(haze);
    const used = new Uint8Array(count);
    const order = shuffled();
    dots.slice(0, count).forEach((at, i) => {
      const dot = order[i]!;
      target.set(at, dot * 3);
      used[dot] = 1;
      mark?.(dot, i);
    });
    return { target, used };
  };
  const scenes = [place(hexagonScene(count)), place(towersScene(count)), place(sheets.dots, (dot, i) => (sheet[dot] = sheets.sheet[i]!))] as const;
  return { count, haze, targets: [scenes[0].target, scenes[1].target, scenes[2].target], used: [scenes[0].used, scenes[1].used, scenes[2].used], sheet, stagger, phase };
}

// Progress -------------------------------------------------------------------------------------------------

/** The haze's size (units); `alpha` is a dot's strength in it. */
export const HAZE = { r: 1.32, h: 0.62, y: 0.2, alpha: 0.25 } as const;
/** Around a boundary: how long before it the cloud starts to loosen (and after it, is formed again), and
 *  how much of that is the dots setting off one after another. */
export const LOOSEN = { window: 0.28, stagger: 0.1 } as const;
const LEG = LOOSEN.window - LOOSEN.stagger - 0.005;
/** When the pile is built, sheet by sheet. */
export const BUILD = { from: 2.04, to: 2.9 } as const;
export const buildAt = (progress: number) => clamp((progress - BUILD.from) / (BUILD.to - BUILD.from));
/** How far a dot of a sheet has come: each sheet has its fifth of the build, the bottom one first. */
export const sheetAt = (build: number, sheet: number, stagger: number) => {
  // The very end of its fifth is every dot in place, whatever the rounding.
  const own = build * SHEETS - sheet;
  return own >= 1 - 1e-9 ? 1 : smooth((own - 0.35 * stagger) / 0.64);
};

export const sceneAt = (progress: number) => Math.min(BEATS - 1, Math.max(0, Math.floor(progress)));

/** How formed a dot is, from 0 (in the haze) to 1 (in its place in the scene). */
export function formed(progress: number, scene: number, stagger: number, sheet: number): number {
  if (scene === 2) return sheet < 0 ? 0 : sheetAt(buildAt(progress), sheet, stagger);
  const into = scene === 0 ? 1 : smooth((progress - scene - LOOSEN.stagger * stagger) / LEG);
  const out = smooth((progress - (scene + 1 - LOOSEN.window) - LOOSEN.stagger * stagger) / LEG);
  return Math.min(into, 1 - out);
}

/** Every dot's place and how formed it is, at a progress. Writes into the arrays given, so nothing is
 *  allocated per frame. */
export function morph(cloud: Cloud, progress: number, places: Float32Array, forms: Float32Array): void {
  const scene = sceneAt(progress);
  const target = cloud.targets[scene]!;
  const used = cloud.used[scene]!;
  for (let i = 0; i < cloud.count; i++) {
    const k = used[i] ? formed(progress, scene, cloud.stagger[i]!, cloud.sheet[i]!) : 0;
    forms[i] = k;
    for (let a = i * 3; a < i * 3 + 3; a++) places[a] = k === 1 ? target[a]! : cloud.haze[a]! + (target[a]! - cloud.haze[a]!) * k;
  }
}

// The camera --------------------------------------------------------------------------------------------------

/** Degrees: `pitch` looks down, `yaw` turns the shape. `y` is the height looked at; `zoom` the shape's size. */
export interface Camera {
  pitch: number;
  yaw: number;
  y: number;
  zoom: number;
}
export const CAMERAS: readonly { from: Camera; to: Camera }[] = [
  { from: { pitch: 55, yaw: 0, y: 0, zoom: 1 }, to: { pitch: 48, yaw: 25, y: 0, zoom: 1 } },
  { from: { pitch: 20, yaw: -35, y: 0.4, zoom: 0.94 }, to: { pitch: 20, yaw: -5, y: 0.4, zoom: 0.94 } },
  { from: { pitch: 32, yaw: 20, y: 0.46, zoom: 1 }, to: { pitch: 32, yaw: -15, y: 0.46, zoom: 1 } },
];
const poseBetween = (a: Camera, b: Camera, k: number): Camera => ({ pitch: mix(a.pitch, b.pitch, k), yaw: mix(a.yaw, b.yaw, k), y: mix(a.y, b.y, k), zoom: mix(a.zoom, b.zoom, k) });

/** The haze window around the nearest boundary: which one, and how far through it, 0 to 1; or none. */
function crossing(progress: number): { boundary: number; k: number } | null {
  for (let b = 1; b < BEATS; b++) if (Math.abs(progress - b) < LOOSEN.window) return { boundary: b, k: (progress - b + LOOSEN.window) / (2 * LOOSEN.window) };
  return null;
}

/** The camera at a progress: through each beat's turn, and smoothly from one to the next in the haze. */
export function cameraAt(progress: number): Camera {
  const p = Math.min(BEATS, Math.max(0, progress));
  const across = crossing(p);
  if (across) return poseBetween(CAMERAS[across.boundary - 1]!.to, CAMERAS[across.boundary]!.from, smooth(across.k));
  const scene = sceneAt(p);
  const start = scene === 0 ? 0 : scene + LOOSEN.window;
  const end = scene === BEATS - 1 ? BEATS : scene + 1 - LOOSEN.window;
  return poseBetween(CAMERAS[scene]!.from, CAMERAS[scene]!.to, smooth((p - start) / (end - start)));
}

/** How far the viewer is (units). */
export const DISTANCE = 4.4;
export interface Seen {
  x: number;
  y: number;
  scale: number;
}
/** What the camera sees of a place: x and y in units from the shape's middle (y down), and its scale, over 1
 *  when near. The camera's turns are worked out once; each call writes into `out`. */
export function projector(camera: Camera): (x: number, y: number, z: number, out: Seen) => Seen {
  const [cy, sy, cp, sp] = [Math.cos(rad(camera.yaw)), Math.sin(rad(camera.yaw)), Math.cos(rad(camera.pitch)), Math.sin(rad(camera.pitch))];
  return (x, y, z, out) => {
    const near = z * cy - x * sy;
    const up = y - camera.y;
    out.scale = DISTANCE / (DISTANCE - (up * sp + near * cp));
    out.x = (x * cy + z * sy) * out.scale * camera.zoom;
    out.y = (near * sp - up * cp) * out.scale * camera.zoom;
    return out;
  };
}
export const project = ([x, y, z]: Vec3, camera: Camera): Seen => projector(camera)(x, y, z, { x: 0, y: 0, scale: 1 });

/** A dot's size (px, corner to corner) and strength by how near it is. */
export const DOT = { size: [2.9, 4.6], alpha: [0.45, 1] } as const;
const NEAR = [DISTANCE / (DISTANCE + 1.2), DISTANCE / (DISTANCE - 1.2)] as const;
/** 0 far to 1 near. */
export const nearness = (scale: number) => clamp((scale - NEAR[0]) / (NEAR[1] - NEAR[0]));

// The stage -----------------------------------------------------------------------------------------------------

/** The side each beat's text is on; its shape is on the other. */
export const TEXT_SIDES = ["left", "right", "left"] as const;
/** Half of the change from one text to the next, either side of the boundary. */
export const TEXT_FADE = 0.09;
/** How visible a beat's text is. */
export function textOpacity(beat: number, progress: number): number {
  const into = beat === 0 ? 1 : clamp((progress - beat + TEXT_FADE) / (2 * TEXT_FADE));
  const out = beat === BEATS - 1 ? 0 : clamp((progress - beat - 1 + TEXT_FADE) / (2 * TEXT_FADE));
  return Math.min(into, 1 - out);
}

/** The middle of the shape across the columns' width: 0.75 in the right half, 0.25 in the left. */
export function shapeX(progress: number): number {
  const at = (beat: number) => (TEXT_SIDES[beat] === "left" ? 0.75 : 0.25);
  const p = Math.min(BEATS, Math.max(0, progress));
  const across = crossing(p);
  return across ? mix(at(across.boundary - 1), at(across.boundary), smooth(across.k)) : at(sceneAt(p));
}

/** How far each scene's formed shape reaches from its middle at any moment (units; tested). */
export const REACH = [
  { x: 1.02, y: 0.89 },
  { x: 1.06, y: 0.93 },
  { x: 0.91, y: 0.98 },
] as const;
/** The shapes' size against the first version's (a box of 2.36 by 2.3 units in half of the columns). */
export const GROW = 1.25;
/** Kept clear at the sides of a shape's half of the window, and at the stage's top and bottom (px). */
export const MARGIN = { x: 8, y: 24 } as const;
const across = (progress: number, of: (beat: number) => number) => {
  const c = crossing(progress);
  return c ? mix(of(c.boundary - 1), of(c.boundary), smooth(c.k)) : of(sceneAt(progress));
};
/** Pixels per unit and the shape's middle on the pinned stage: as big as asked, or as fits its half of it. */
export function stagePlace(progress: number, columns: { left: number; width: number }, width: number, height: number): { unit: number; x: number } {
  const wanted = GROW * Math.min(columns.width / 2 / 2.36, height / 2.3);
  const unitOf = (beat: number) => Math.min(wanted, (width / 2 - 2 * MARGIN.x) / 2 / REACH[beat]!.x, (height / 2 - MARGIN.y) / REACH[beat]!.y);
  const middleOf = (beat: number) => {
    const start = TEXT_SIDES[beat] === "left" ? width / 2 : 0;
    const reach = REACH[beat]!.x * unitOf(beat) + MARGIN.x;
    return Math.min(start + width / 2 - reach, Math.max(start + reach, columns.left + columns.width * shapeX(beat + 0.5)));
  };
  return { unit: across(progress, unitOf), x: across(progress, middleOf) };
}
/** In portrait every shape has the top of the stage, `room` px, to itself, in the middle; the text is below it.
 *  As stagePlace, with the shape's middle from the stage's top. */
export function portraitPlace(progress: number, width: number, room: number): { unit: number; x: number; y: number } {
  const unitOf = (beat: number) => Math.min((width / 2 - MARGIN.x) / REACH[beat]!.x, (room / 2 - MARGIN.x) / REACH[beat]!.y);
  return { unit: across(progress, unitOf), x: width / 2, y: room / 2 };
}
/** Pixels per unit of a still picture. */
export const unitFor = (width: number, height: number) => Math.min((width / 2 - 4) / 1.06, (height / 2 - 10) / 0.98);

/** Idle drift: each dot moves this far (px) about its place, once in about this long (s). */
export const WOBBLE = { px: 1.3, seconds: 7 } as const;
export const wobble = (phase: number, seconds: number) => WOBBLE.px * Math.sin(phase + (seconds * 2 * Math.PI) / WOBBLE.seconds);

/** The poses of the still pictures: each scene at its beat's middle, the pile finished. */
export const STILLS = [0.5, 1.5, BEATS] as const;
