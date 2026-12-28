/**
 * The shapes and the look of the four sector objects (sector-drawings.tsx), each a model of hexagonal prisms in
 * CSS 3D, in units of their 480 x 400 box; and how much scrolling each takes (src/site/motion/sector-motion.tsx).
 * Pure numbers, no DOM.
 */
export const VIEW = { width: 480, height: 400 } as const;
export type Sector = "incubators" | "accelerators" | "universities" | "government";
export type Point = readonly [number, number];

/**
 * The LOOK of all four, and only here: `base` is the lightbulb's and everyone's, the others say where they differ.
 * The drawing hands it to the styles as custom properties (`side` is --model-side), the motion reads the angles.
 * Tones and alphas are percentages of the theme's own colours, lengths are units (400 to the drawing's height).
 */
const base = {
  // Camera, degrees and units.
  tilt: 24, // how far it looks down
  turnFrom: 30, // the object's turn when its assembly starts
  turn: 42, // and when it is finished: three sides in view, in three tones
  perspective: 1200,
  scale: 1.12,
  foot: 136, // where the ground under its middle is, below the middle of the drawing
  // Faces: how solid each is, by the part its piece plays (the rest is see-through).
  alphaBase: 92, // what the object stands on: steps, crown, screw, ground plate
  alphaBody: 92, // what it is made of: cells, columns, beam, board
  alphaUpper: 86, // the light pieces on top
  alphaGlass: 46, // the bulb's glass
  // And how much ink is in it; each piece adds its own `tone`, so that neighbours are a step apart.
  topInk: 11, // in a top
  shadeLit: 20, // in a side that faces the light
  shadeDark: 48, // and in one that faces away
  light: 52, // where the light comes from: degrees to the left of the viewer
  sheen: 18, // white along each side's upper edge, fading down
  under: 12, // ink there instead, where a wider slab above throws its shade
  // The soft border, 1px round every face: this much ink over the face's own colour.
  border: 17,
  // Lime.
  wire: 45, // the bulb's filament before it is lit
  wireWidth: 15, // units
  wireEdge: 34, // the lit one's soft edge: this much ink in the lime
  wireFore: 46, // it stands this far before the axis, so that there is less glass over it, units
  halo: 50, // the soft light round it when it is
  haloSize: 74, // from its middle to where it ends, units
  limeShade: 35, // how much of a side's shade (percent) a lit lime side keeps
  // On the ground.
  shadow: 20,
  shadowWidth: 190,
  shadowDepth: 52,
  // How a slab arrives: from this far up (units), turned and tipped by this much (degrees).
  drop: 40,
  twist: 34,
  tip: 9,
  // Once it is whole: each piece drifts up and down by this much (px either way) and turns by this much (degrees
  // either way), a wave every `period` seconds, each step up (or out) `phase` seconds behind the one before.
  drift: 2,
  sway: 0.5,
  period: 6,
  phase: 0.3,
  // The lime dims by this much (percent) and comes back, every `breathPeriod` seconds.
  breath: 8,
  breathPeriod: 4,
};
export type Look = Readonly<typeof base>;
export const SECTOR_LOOK: { base: Look } & Record<Sector, Partial<Look>> = {
  base,
  accelerators: {},
  incubators: { tilt: 36, turnFrom: 40, turn: 50, scale: 1.08, foot: 16, twist: 0, tip: 0, shadowWidth: 410, shadowDepth: 250, shadow: 14 },
  universities: { tilt: 22, scale: 1.2, foot: 62, shadowWidth: 250, shadowDepth: 96 },
  government: { turnFrom: 8, turn: 20, scale: 1.15, foot: 70, twist: 12, tip: 4, shadowWidth: 420, shadowDepth: 130 },
};
export const lookOf = (sector: Sector): Look => ({ ...base, ...SECTOR_LOOK[sector] });

/**
 * The scroll of every card, in screens. Its object is put together from the card's top at `start` of the window's
 * height, over `build` (1.8 times the 0.65 it took when it had to be finished as the card came to rest), so
 * partly with the card already held; then it stays whole for `hold` before the next card starts to cover it. The
 * space that takes is .sector-slot::after in index.css and home-touch.css: build + hold, less the way up to the
 * card's place (0.19 and 20px) and the 0.4 below every card.
 */
export const SECTOR_SCROLL = { start: 0.55, build: 1.125, hold: 0.4 } as const;

/** One hexagonal prism of a model: where its middle stands, corner to centre, and height. */
export interface Piece {
  x?: number;
  y?: number;
  z: number;
  r: number;
  h: number;
  /** Turned about its middle (degrees), after being stretched along and across. */
  spin?: number;
  stretch?: Point;
  /** Steps after the first in the idle wave. */
  beat: number;
  kind?: string;
  /** The part it plays, which says how solid it is (alphaBase and so on), and more ink in all its faces. */
  role: "base" | "body" | "upper" | "glass";
  tone?: number;
  /** Shaded by a wider piece above it. */
  under?: boolean;
  /** Grows out of the ground instead of coming down. */
  grow?: boolean;
  /** Its top lights up: this much lime (percent) in a solid face. */
  lit?: number;
  /** Is lime itself, always. */
  own?: boolean;
  /** The lime prism that lights up over it; `z` from the piece's own foot. */
  lime?: { z: number; r: number; h: number };
}

const round = (n: number) => Math.round(n * 100) / 100;
const rad = (degrees: number) => (degrees * Math.PI) / 180;
/** The direction a side faces, in degrees round from the viewer to the left. Side k of a prism is 60k round. */
export function facing(side: number, { spin = 0, stretch: [sx, sy] = [1, 1] }: Pick<Piece, "spin" | "stretch"> = {}): number {
  const a = rad(side * 60);
  return (Math.atan2(Math.sin(a) / sx, Math.cos(a) / sy) * 180) / Math.PI + spin;
}
/** The sides of a piece that ever face the viewer; the others stay behind, however far it is turned. The margin is
 *  for the perspective, which shows a little more of a piece that is off the middle. */
export const sidesOf = (look: Look, piece?: Pick<Piece, "spin" | "stretch">): number[] =>
  [0, 1, 2, 3, 4, 5].filter((k) => [look.turnFrom, look.turn].some((turn) => [-1, 0, 1].some((way) => Math.cos(rad(facing(k, piece) + turn + way * look.twist)) > -0.17)));
/** How much ink is in a side (percent), by how far it is turned from the light. */
export function inkOf(look: Look, side: number, piece?: Pick<Piece, "spin" | "stretch">): number {
  const away = Math.min(1, (1 - Math.cos(rad(facing(side, piece) + look.turn - look.light))) / 1.2);
  return Math.round((look.shadeLit + (look.shadeDark - look.shadeLit) * away) * 10) / 10;
}

/** Slabs one on another: each has its height and the gap under it. */
function stack<T extends { h: number; gap: number }>(slabs: readonly T[], from = 0) {
  let foot = from;
  return slabs.map(({ gap, ...slab }) => {
    const z = foot + gap;
    foot = z + slab.h;
    return { ...slab, z };
  });
}
/** Lime that covers a piece as it lights up: a hair larger, so that the two never share a face. */
const cover = (r: number, h: number) => ({ z: -0.4, r: r + 0.6, h: h + 0.8 });

/** Accelerators: a lightbulb, from the foot of the screw to the cap. */
export const BULB: Piece[] = (() => {
  const parts: { kind: "screw" | "neck" | "dome" | "cap"; r: number; h: number; gap: number }[] = [
    { kind: "screw", r: 24, h: 9, gap: 0 },
    { kind: "screw", r: 41, h: 12, gap: 1 },
    { kind: "screw", r: 43, h: 12, gap: 4 },
    { kind: "screw", r: 43, h: 12, gap: 4 },
    { kind: "neck", r: 47, h: 18, gap: 4 },
    { kind: "neck", r: 57, h: 18, gap: 1 },
    { kind: "dome", r: 73, h: 18, gap: 1 },
    { kind: "dome", r: 90, h: 19, gap: 1 },
    { kind: "dome", r: 102, h: 20, gap: 1 },
    { kind: "dome", r: 109, h: 21, gap: 1 },
    { kind: "dome", r: 110, h: 21, gap: 1 },
    { kind: "dome", r: 104, h: 20, gap: 1 },
    { kind: "dome", r: 92, h: 18, gap: 1 },
    { kind: "dome", r: 74, h: 15, gap: 1 },
    { kind: "cap", r: 49, h: 11, gap: 1 },
  ];
  return stack(parts).map((s, i) => ({ ...s, beat: i, role: s.kind === "screw" ? "base" : "glass", tone: s.kind === "screw" ? 6 + (i % 2) * 5 : 0, under: (parts[i + 1]?.r ?? 0) > s.r }));
})();

/** The filament, standing on the bulb's axis: across, and up from the foot. Two wires out of the neck and the
 *  coil between them. Each slab carries the piece inside it, so no two faces of the model ever cross. */
export const FILAMENT: readonly Point[] = [[-16, 97], [-50, 164], [-27, 222], [0, 160], [27, 222], [50, 164], [16, 97]];
export const FILAMENT_HALF = 80;
/** The middle of its light, up the axis. */
export const HALO_Z = 186;
export const FILAMENT_PATH = `M${FILAMENT.map(([x, z]) => `${x} ${-z}`).join(" L")}`;
const [WIRE_FOOT, WIRE_HEAD] = [Math.min(...FILAMENT.map((p) => p[1])), Math.max(...FILAMENT.map((p) => p[1])) + 10];
export const holdsFilament = (s: Pick<Piece, "z" | "h">) => s.z + s.h > WIRE_FOOT && s.z < WIRE_HEAD;

/** Incubators: a honeycomb on a thin plate, side to side, in three tiers: the centre cell, six round it, and twelve
 *  round those. `wave` is how far out a cell is: 0 to 3, the outer ring being nearer at its flats than its corners. */
export const COMB = { r: 36, gap: 4, plate: { r: 184, h: 6 }, tiers: [{ h: 64, tone: 0, lit: 100 }, { h: 41, tone: 5, lit: 52 }, { h: 18, tone: 0, lit: 0 }] } as const;
export const PLATE: Piece = { ...COMB.plate, z: 0, spin: 30, beat: 0, role: "base", tone: 13, kind: "plate" };
export const CELLS: (Piece & { wave: number })[] = (() => {
  const step = Math.sqrt(3) * COMB.r + COMB.gap;
  const at = (wave: number, i: number, away: number, angle: number, tier = COMB.tiers[Math.min(wave, 2)]!): Piece & { wave: number } => ({
    x: round(-Math.sin(rad(angle)) * away),
    y: round(Math.cos(rad(angle)) * away),
    z: COMB.plate.h + 1,
    r: COMB.r,
    ...tier,
    role: "body",
    beat: round(wave * 2 + i * 0.25),
    grow: true,
    wave,
  });
  const rings = [
    { wave: 1, away: step, from: 0 },
    { wave: 2, away: Math.sqrt(3) * step, from: 30 },
    { wave: 3, away: 2 * step, from: 0 },
  ];
  return [at(0, 0, 0, 0), ...rings.flatMap(({ wave, away, from }) => Array.from({ length: 6 }, (_, i) => at(wave, i, away, from + i * 60)))];
})();

/** Universities: a graduation cap. The crown, the board (a slab stretched across, one corner to the viewer), its
 *  button and cord, and the tassel hanging off the board's near right corner. */
export const CAP = { crown: 4, board: { r: 128, stretch: [1, 1.42] as Point, spin: 60 }, links: 5 } as const;
export const CROWN: Piece[] = stack([90, 87, 84, 81].map((r) => ({ r, h: 19, gap: 1 }))).map((s, i) => ({ ...s, beat: i, kind: "crown", role: "base", tone: 12 - i * 4, under: i === CAP.crown - 1 }));
const boardFoot = CROWN.at(-1)!.z + CROWN.at(-1)!.h + 1;
export const BOARD: Piece = { ...CAP.board, z: boardFoot, h: 9, beat: CAP.crown, kind: "board", role: "body", tone: 4, lit: 24 };
/** Where the tassel hangs: just off the corner, level with the top of the board. */
export const HANG = (() => {
  const { r, stretch, spin } = CAP.board;
  const [cx, cy] = [Math.cos(rad(-60)) * r * stretch[0] * 1.04, Math.sin(rad(-60)) * r * stretch[1] * 1.04];
  const [s, c] = [Math.sin(rad(spin)), Math.cos(rad(spin))];
  return { x: round(cx * c - cy * s), y: round(cx * s + cy * c), z: BOARD.z + BOARD.h + 3 };
})();
export const CORD_WIDTH = 7;
export const TRIM: Piece[] = (() => {
  const top = BOARD.z + BOARD.h + 1.2;
  const long = Math.hypot(HANG.x, HANG.y);
  return [
    // A flat strip, from the button to the tassel (its `r` is half its length).
    { kind: "cord", x: round(HANG.x / 2), y: round(HANG.y / 2), z: top, r: round(long / 2), h: 1, spin: round((Math.atan2(HANG.y, HANG.x) * 180) / Math.PI), beat: CAP.crown, role: "upper", own: true },
    { kind: "button", z: top, r: 11, h: 6, beat: CAP.crown, role: "upper", own: true },
  ];
})();
/** The tassel's links, down from where it hangs: a knot, then ever wider. */
export const TASSEL: Piece[] = (() => {
  let foot = 0;
  return [{ r: 5, h: 15 }, { r: 8, h: 8 }, { r: 6.5, h: 14 }, { r: 8, h: 14 }, { r: 9.5, h: 14 }].map(({ r, h }, i) => {
    foot -= h + (i ? 1.4 : 0);
    return { kind: "link", z: round(foot), r, h, beat: CAP.crown + 0.6 + i * 0.6, role: "upper", own: true };
  });
})();

/** Government and donor programs: a columned hall. Every slab of it is stretched along the front. */
export const HALL: { steps: Piece[]; columns: Piece[]; roof: Piece[] } = (() => {
  const long: Point = [1.62, 0.72];
  const steps = stack([108, 99, 90].map((r) => ({ r, h: 12, gap: 1 }))).map((s, i) => ({ ...s, kind: "step", role: "base" as const, tone: 14 - i * 5, stretch: long, beat: i }));
  const floor = steps[2]!.z + 12;
  const columns = Array.from({ length: 6 }, (_, i): Piece => ({ kind: "column", x: (i - 2.5) * 38, y: 0, z: floor + 2.5, r: 11, h: 92, beat: round(3 + i * 0.25), grow: true, role: "body", tone: 2, under: true }));
  const roof = stack(
    [
      { kind: "band", role: "body", tone: 6, r: 80, h: 7, gap: 3, under: true, lime: cover(80, 7) },
      { kind: "beam", role: "body", tone: 10, r: 90, h: 15, gap: 1.6 },
      { kind: "pediment", role: "upper", tone: 5, r: 70, h: 9, gap: 1 },
      { kind: "crest", role: "upper", tone: 0, r: 44, h: 8, gap: 1 },
    ] as const,
    floor + 2.5 + 92,
  ).map((s, i) => ({ ...s, stretch: long, beat: 5 + i }));
  return { steps, columns, roof };
})();
