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

/** Accelerators: slabs from the foot of the screw to the top of the glass. */
export const BULB_SQUASH = 0.24;
export const BULB = (() => {
  const parts: { part: "screw" | "neck" | "dome"; r: number; h: number; gap: number }[] = [
    { part: "screw", r: 16, h: 8, gap: 0 },
    { part: "screw", r: 31, h: 11, gap: 1 },
    { part: "screw", r: 34, h: 11, gap: 3 },
    { part: "screw", r: 36, h: 11, gap: 3 },
    { part: "neck", r: 42, h: 18, gap: 4 },
    { part: "neck", r: 54, h: 18, gap: 1 },
    { part: "dome", r: 72, h: 18, gap: 1 },
    { part: "dome", r: 90, h: 20, gap: 1 },
    { part: "dome", r: 102, h: 22, gap: 1 },
    { part: "dome", r: 107, h: 22, gap: 1 },
    { part: "dome", r: 105, h: 21, gap: 1 },
    { part: "dome", r: 96, h: 20, gap: 1 },
    { part: "dome", r: 80, h: 18, gap: 1 },
    { part: "dome", r: 56, h: 15, gap: 1 },
  ];
  let foot = 366;
  return parts.map((p) => {
    foot -= p.gap + p.h;
    return { ...p, y: foot };
  });
})();
/** The filament: two wires up from the neck and the coil between them. */
export const FILAMENT = "M221 270 L206 190 L217 152 L228 190 L240 152 L252 190 L263 152 L274 190 L259 270";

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
