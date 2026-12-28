/**
 * The shapes of the four sector drawings (sector-drawings.tsx), in units of their 480 x 400 box, and how each
 * is put together (src/site/motion/sector-motion.tsx). Pure numbers, no DOM.
 */
export const VIEW = { width: 480, height: 400 } as const;

export type Point = readonly [number, number];
export const pointsOf = (points: readonly Point[]) => points.map(([x, y]) => `${round(x)},${round(y)}`).join(" ");
const round = (n: number) => Math.round(n * 10) / 10;

/** A hexagonal slab seen from above: its top, its three near sides from left to right, and its near rim. */
export function slab(cx: number, cy: number, r: number, h: number, squash: number) {
  const top = Array.from({ length: 6 }, (_, i): Point => [cx + r * Math.cos((i * Math.PI) / 3), cy + r * squash * Math.sin((i * Math.PI) / 3)]);
  const rim = [top[3]!, top[2]!, top[1]!, top[0]!];
  const down = ([x, y]: Point): Point => [x, y + h];
  return { top, rim, sides: [0, 1, 2].map((i): Point[] => [rim[i]!, rim[i + 1]!, down(rim[i + 1]!), down(rim[i]!)]) };
}

/** Incubators: six cells round a centre one, far to near. `from` is the way each slides in from. */
export const CELL = { r: 70, h: 28, squash: 0.56, gap: 5, slide: 96, near: 12 } as const;
export const CELLS = (() => {
  const reach = Math.sqrt(3) * CELL.r + CELL.gap;
  const around = Array.from({ length: 6 }, (_, i) => {
    const turn = Math.PI / 6 + (i * Math.PI) / 3;
    const [dx, dy] = [Math.cos(turn), Math.sin(turn) * CELL.squash];
    return { x: 240 + reach * dx, y: 186 + reach * dy, from: [dx, dy] as Point, order: i + 1 };
  });
  return [{ x: 240, y: 186, from: [0, 0] as Point, order: 0 }, ...around].sort((a, b) => a.y - b.y);
})();

/**
 * Accelerators: a lightbulb of hexagonal prisms in CSS 3D. Everything about its LOOK is here, and only here:
 * the drawing hands it to the styles as custom properties (`side` is --bulb-side), the motion reads the angles.
 * Tones and alphas are percentages of the theme's own colours, lengths are units (400 to the drawing's height).
 */
export const BULB_LOOK = {
  // Camera, degrees and units.
  tilt: 24, // how far it looks down
  turnFrom: 30, // the object's turn when its card starts to rise
  turn: 42, // and when it is finished: three sides in view, in three tones
  perspective: 1200,
  scale: 1.12,
  // Faces: how much of the white shows (the rest is see-through), and how much ink is in it.
  top: 54,
  side: 52,
  shadeLit: 9, // ink in a side that faces the light
  shadeDark: 46, // and in one that faces away
  light: 52, // where the light comes from: degrees to the left of the viewer
  sheen: 42, // white along each side's upper edge, fading down
  under: 9, // ink there instead, where a wider slab above throws its shade
  ring: 12, // more ink in the screw's rings
  // Edges, 1px and white: along each side's top, and half as strong down its corners.
  edge: 60,
  // Lime, once it is lit: the rim light round each glass slab's top, and what the top itself takes on.
  rim: 45,
  rimWidth: 3.5, // px, seen at a slant: under half of it shows
  inset: 2, // the rim light's way in from the edge, units
  tint: 9,
  wire: 38, // the filament before it is lit
  halo: 38, // the soft light round it
  // On the ground.
  shadow: 20,
  // How each slab arrives: from this far up (units), turned and tipped by this much (degrees).
  drop: 40,
  twist: 34,
  tip: 9,
  // Once it is whole: each slab drifts up and down by this much (px either way) and turns by this much (degrees
  // either way), a wave every `period` seconds, each slab `phase` seconds behind the one under it.
  drift: 2,
  sway: 0.5,
  period: 6,
  phase: 0.3,
  // The filament and the rim light dim by this much (percent) and come back, every `breathPeriod` seconds.
  breath: 8,
  breathPeriod: 4,
} as const;

/** The sides of a slab that ever face the viewer: the other two stay behind, however far it is turned. */
export const BULB_SIDES = [0, 1, 4, 5] as const;
/** How much ink is in a side (percent), by how far it is turned from the light. */
export const inkOf = (side: number): number => {
  const { turn, light, shadeLit, shadeDark } = BULB_LOOK;
  const away = Math.min(1, (1 - Math.cos(((side * 60 + turn - light) * Math.PI) / 180)) / 1.2);
  return Math.round((shadeLit + (shadeDark - shadeLit) * away) * 10) / 10;
};

/**
 * The lightbulb's scroll, in screens. It is put together from its card's top at `start` of the window's height,
 * over `build` (2.5 times the 0.65 the other cards take), most of it with the card already held; then it stays
 * whole for `hold` before the next card starts to cover it. The space that takes is .sector-slot:has(.bulb)::after
 * in index.css and home-touch.css: build + hold, less the way up to the card's place (0.19 and 20px) and the
 * 0.4 below every card.
 */
export const BULB_SCROLL = { start: 0.55, build: 1.6, hold: 1.25 } as const;

/** The slabs, from the foot of the screw to the cap: radius and height, and where each stands. */
export const BULB = (() => {
  const parts: { part: "screw" | "neck" | "dome" | "cap"; r: number; h: number; gap: number }[] = [
    { part: "screw", r: 24, h: 9, gap: 0 },
    { part: "screw", r: 41, h: 12, gap: 1 },
    { part: "screw", r: 43, h: 12, gap: 4 },
    { part: "screw", r: 43, h: 12, gap: 4 },
    { part: "neck", r: 47, h: 18, gap: 4 },
    { part: "neck", r: 57, h: 18, gap: 1 },
    { part: "dome", r: 73, h: 18, gap: 1 },
    { part: "dome", r: 90, h: 19, gap: 1 },
    { part: "dome", r: 102, h: 20, gap: 1 },
    { part: "dome", r: 109, h: 21, gap: 1 },
    { part: "dome", r: 110, h: 21, gap: 1 },
    { part: "dome", r: 104, h: 20, gap: 1 },
    { part: "dome", r: 92, h: 18, gap: 1 },
    { part: "dome", r: 74, h: 15, gap: 1 },
    { part: "cap", r: 49, h: 11, gap: 1 },
  ];
  let foot = 0;
  return parts.map(({ gap, ...p }) => {
    const z = foot + gap;
    foot = z + p.h;
    return { ...p, z };
  });
})();

/** The filament, standing on the bulb's axis: across, and up from the foot. Two wires out of the neck and the
 *  coil between them. Each slab carries the piece inside it, so no two faces of the model ever cross. */
export const FILAMENT: readonly Point[] = [[-15, 82], [-38, 170], [-26, 214], [-13, 170], [0, 214], [13, 170], [26, 214], [38, 170], [15, 82]];
export const FILAMENT_HALF = 50;
export const FILAMENT_PATH = `M${FILAMENT.map(([x, z]) => `${x} ${-z}`).join(" L")}`;
const [WIRE_FOOT, WIRE_HEAD] = [Math.min(...FILAMENT.map((p) => p[1])), Math.max(...FILAMENT.map((p) => p[1])) + 10];
export const holdsFilament = (s: { z: number; h: number }) => s.z + s.h > WIRE_FOOT && s.z < WIRE_HEAD;

/** Universities: the band, and the board that tilts down onto it. */
export const CAP = { squash: 0.42, band: { y: 246, r: 88, h: 64 }, board: { y: 228, half: 182, thick: 11 }, open: 36, lift: 20, steps: 8 } as const;
/** The board tipped up by `tilt` degrees about its near corner and lifted: its top and its two near edges. */
export function boardAt(tilt: number, lift: number) {
  const { half, thick, y } = CAP.board;
  const a = (tilt * Math.PI) / 180;
  const rise = Math.sqrt(1 - CAP.squash ** 2);
  const put = (x: number, z: number, under: number): Point => {
    const back = half - z;
    const height = back * Math.sin(a) - under * Math.cos(a);
    const depth = half - back * Math.cos(a) - under * Math.sin(a);
    return [240 + x, y + depth * CAP.squash - (height + lift) * rise];
  };
  const [left, near, right, far] = ([[-half, 0], [0, half], [half, 0], [0, -half]] as const).map(([x, z]) => [put(x, z, 0), put(x, z, thick)] as const) as [Edge, Edge, Edge, Edge];
  return { top: [left[0], near[0], right[0], far[0]], left: [left[0], near[0], near[1], left[1]], right: [near[0], right[0], right[1], near[1]], rim: [left[0], near[0], right[0]] };
}
type Edge = readonly [Point, Point];
/** The poses from open to shut: slow to leave, quicker as it falls. */
export const BOARD_POSES = Array.from({ length: CAP.steps + 1 }, (_, i) => {
  const left = 1 - (i / CAP.steps) ** 1.7;
  return boardAt(CAP.open * left, CAP.lift * left);
});
/** The cord leaves the button, crosses the board to its near right edge, and hangs. */
export const TASSEL = { from: [240, 228] as Point, edge: [378, 246.5] as Point, drop: 78 } as const;

/** Government and donor programs: three steps, five columns, the beam and the pediment. */
export const HALL = (() => {
  const steps = [0, 1, 2].map((i) => ({ x: 240 - (178 - i * 17), width: 2 * (178 - i * 17), y: 340 - i * 23, h: 17, lip: 10 }));
  const floor = steps[2]!.y - 5;
  const columns = Array.from({ length: 5 }, (_, i) => ({ x: 240 + (i - 2) * 56, top: floor - 144, h: 144 }));
  const beam = { x: 240 - 138, width: 276, y: floor - 144 - 20, h: 20 };
  const eaves = beam.y - 9;
  return { steps, floor, columns, beam, eaves, half: 152, peak: eaves - 66 };
})();
