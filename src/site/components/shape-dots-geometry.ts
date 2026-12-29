import { BOARD, BULB, CELLS, CROWN, HALL, HANG, TASSEL, TRIM, lookOf, type Piece, type Sector } from "./sector-geometry";

/**
 * The dots of the Who it's for page (drawn by src/site/motion/shape-dots.ts): the four sector objects of the home
 * page, each as the same few hundred dots, and the way from one to the next. The shapes are the objects' own
 * pieces (sector-geometry.ts) in their finished pose, seen from their own camera: every dot lies on the face that
 * shows there. Pure numbers, no DOM; the same every time.
 */
export type Point = { x: number; y: number };
export const SHAPES: readonly Sector[] = ["incubators", "accelerators", "universities", "government"];
export const COUNT = { wide: 600, small: 360 } as const;
export const SMALL_WIDTH = 768;
export const shapeDotCount = (width: number, touch: boolean) => (touch || width < SMALL_WIDTH ? COUNT.small : COUNT.wide);
/** The first third of the dots is ink-grey, the rest lime, and each dot keeps its colour all the way. */
export const greyCount = (count: number) => Math.round(count / 3);

const rad = (degrees: number) => (degrees * Math.PI) / 180;
const turn = (x: number, y: number, by: number): readonly [number, number] => [x * Math.cos(by) - y * Math.sin(by), x * Math.sin(by) + y * Math.cos(by)];

/**
 * How each object is looked at and shaded here. `tilt`: how far down (degrees), where it differs from the object's
 * own camera. `dark`: how dark a piece is, the darkest third being grey. `slope`: darker towards the right, per
 * unit. `seam`: what is left free along every face's edge, as a share of the way between two dots.
 */
interface View {
  tilt?: number;
  seam: number;
  slope: number;
  dark(piece: Piece & { wave?: number }, side: boolean): number;
}
const VIEWS: Record<Sector, View> = {
  // From high above, so that the cells show; the ring round the middle is grey.
  incubators: { tilt: 66, seam: 0.3, slope: 0.0005, dark: (p, side) => (p.wave === 1 ? 2 : side ? 0.5 : 0) },
  // The screw, and the side of the glass away from the light.
  accelerators: { seam: 0, slope: 0.01, dark: (p) => (p.role === "base" ? 4 : 0) },
  // The crown under the board.
  universities: { seam: 0.1, slope: 0.002, dark: (p, side) => (p.own ? -2 : p.role === "base" ? 3 : side ? 1 : 0) },
  // The steps, from the ground up; the columns are light.
  government: { seam: 0.1, slope: 0, dark: (p) => (p.role === "base" ? 4 : p.kind === "column" ? -4 : 0) },
};

interface Face {
  shape: Point[];
  /** Nearer pieces are painted over farther ones. */
  order: number;
  /** How dark it is: the darkest places take the grey dots. */
  dark: number;
}

/** What shows of an object: each piece's top and the sides that look at the viewer. */
function facesOf(sector: Sector): Face[] {
  const view = VIEWS[sector];
  const look = { ...lookOf(sector), ...(view.tilt ? { tilt: view.tilt } : {}) };
  const [st, ct] = [Math.sin(rad(look.tilt)), Math.cos(rad(look.tilt))];
  const seen = (x: number, y: number, z: number): Point & { depth: number } => {
    const [px, py] = turn(x, y, rad(look.turn));
    const depth = py * ct + z * st;
    const scale = look.perspective / (look.perspective - depth);
    return { x: px * scale, y: (py * st - z * ct) * scale, depth };
  };
  const hang = TASSEL.map((p) => ({ ...p, x: HANG.x, y: HANG.y, z: HANG.z + p.z }));
  const pieces: Record<Sector, readonly Piece[]> = {
    incubators: CELLS,
    accelerators: BULB,
    universities: [...CROWN, BOARD, ...TRIM.filter((p) => p.kind !== "cord"), ...hang],
    government: [...HALL.steps, ...HALL.columns, ...HALL.roof],
  };
  return pieces[sector].flatMap((piece) => {
    const { x = 0, y = 0, z, r, h, spin = 0, stretch: [sx, sy] = [1, 1] } = piece;
    const corners = [0, 1, 2, 3, 4, 5].map((i) => {
      const [cx, cy] = turn(Math.cos(rad(60 * i)) * r * sx, Math.sin(rad(60 * i)) * r * sy, rad(spin));
      return [x + cx, y + cy] as const;
    });
    const ring = (up: number) => corners.map(([cx, cy]) => seen(cx, cy, up));
    const [foot, top] = [ring(z), ring(z + h)];
    const order = seen(x, y, z + h).depth;
    const sides = corners.flatMap((_, i): Face[] => {
      const j = (i + 1) % 6;
      const shape = [top[i]!, top[j]!, foot[j]!, foot[i]!];
      if (area(shape) >= 0) return [];
      return [{ shape: shape.reverse(), order, dark: view.dark(piece, true) }];
    });
    return [{ shape: top, order, dark: view.dark(piece, false) }, ...sides];
  });
}

/** Twice the area, positive when the corners run clockwise on the screen. */
const area = (shape: readonly Point[]) => shape.reduce((sum, p, i) => sum + p.x * shape[(i + 1) % shape.length]!.y - shape[(i + 1) % shape.length]!.x * p.y, 0);
/** How far inside a face a point is; negative outside. */
const inside = (p: Point, shape: readonly Point[]) =>
  Math.min(
    ...shape.map((a, i) => {
      const b = shape[(i + 1) % shape.length]!;
      return ((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)) / (Math.hypot(b.x - a.x, b.y - a.y) || 1);
    }),
  );

export interface ShapeDots {
  /** The dots' places in a box of 1 x 1 round the middle: x and y between -0.5 and 0.5. */
  dots: Point[];
  /** From one dot to its neighbours, in the same measure. */
  gap: number;
}

function makeShape(sector: Sector, count: number): ShapeDots {
  const faces = facesOf(sector);
  const { seam, slope } = VIEWS[sector];
  const all = faces.flatMap((f) => f.shape);
  const [left, right, top, foot] = [Math.min(...all.map((p) => p.x)), Math.max(...all.map((p) => p.x)), Math.min(...all.map((p) => p.y)), Math.max(...all.map((p) => p.y))];
  const near = [...faces].sort((a, b) => b.order - a.order);
  const fill = (gap: number) => {
    const out: (Point & { dark: number })[] = [];
    const row = gap * 0.866;
    for (let j = 0, y = top + gap / 2; y < foot; y += row, j++)
      for (let x = left + (j % 2 ? gap : gap / 2); x < right; x += gap) {
        const face = near.find((f) => inside({ x, y }, f.shape) > 0);
        if (face && inside({ x, y }, face.shape) > seam * gap) out.push({ x, y, dark: face.dark + slope * x });
      }
    return out;
  };
  // The widest spacing that still gives enough dots.
  let [tight, wide] = [2, 40];
  for (let i = 0; i < 18; i++) {
    const middle = (tight + wide) / 2;
    if (fill(middle).length >= count) tight = middle;
    else wide = middle;
  }
  const found = fill(tight);
  const over = found.length - count;
  const kept = found.filter((_, i) => Math.floor(((i + 1) * over) / found.length) === Math.floor((i * over) / found.length));
  // The darkest third is grey. Within a colour the dots run in strips from left to right, so that a dot travels
  // to about the same part of the next shape.
  const ranked = [...kept].sort((a, b) => b.dark - a.dark || b.y - a.y || a.x - b.x);
  const grey = greyCount(count);
  const strips = (list: typeof ranked) => {
    const byX = [...list].sort((a, b) => a.x - b.x || a.y - b.y);
    const each = Math.ceil(Math.sqrt(list.length));
    return Array.from({ length: Math.ceil(list.length / each) }, (_, i) => byX.slice(i * each, (i + 1) * each).sort((a, b) => a.y - b.y || a.x - b.x)).flat();
  };
  const size = Math.max(right - left, foot - top);
  const [cx, cy] = [(left + right) / 2, (top + foot) / 2];
  return { dots: [...strips(ranked.slice(0, grey)), ...strips(ranked.slice(grey))].map((p) => ({ x: (p.x - cx) / size, y: (p.y - cy) / size })), gap: tight / size };
}

const made = new Map<string, ShapeDots>();
export function shapeOf(index: number, count: number): ShapeDots {
  const key = `${index}/${count}`;
  const known = made.get(key) ?? makeShape(SHAPES[index]!, count);
  made.set(key, known);
  return known;
}

// The way from one to the next ----------------------------------------------------------------------

/** Each dot sets off up to this much later than the first, as a share of the way, and swings out by up to `bow`. */
export const WAY = { stagger: 0.3, bow: 0.16 } as const;
/** From the middle of one text to the middle of the next, the dots travel only in this part of it: by then one
 *  text has left the scene's height and the other has not reached it. */
export const TRAVEL = { from: 0.28, to: 0.72 } as const;

const clamp = (n: number) => Math.min(1, Math.max(0, n));
const smooth = (n: number) => clamp(n) ** 2 * (3 - 2 * clamp(n));
/** A dot's own number, 0 to 1. */
const own = (i: number) => (i * 0.618034) % 1;

/** Where dot i is, `at` being 0 at the first shape, 1 at the second and so on. `side` is the shape's middle:
 *  -1 left to 1 right, moving across with the dots. */
export function dotAt(i: number, at: number, count: number, sides: readonly number[]): Point & { side: number } {
  const from = Math.min(SHAPES.length - 2, Math.max(0, Math.floor(at)));
  const t = clamp(at - from);
  const [a, b] = [shapeOf(from, count).dots[i]!, shapeOf(from + 1, count).dots[i]!];
  const k = smooth((t - own(i) * WAY.stagger) / (1 - WAY.stagger));
  const bow = Math.sin(Math.PI * k) * WAY.bow * (own(i * 7 + 3) * 2 - 1);
  return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k + bow, side: sides[from]! + (sides[from + 1]! - sides[from]!) * k };
}
export function gapAt(at: number, count: number): number {
  const from = Math.min(SHAPES.length - 2, Math.max(0, Math.floor(at)));
  const [a, b] = [shapeOf(from, count).gap, shapeOf(from + 1, count).gap];
  return a + (b - a) * smooth(at - from);
}
