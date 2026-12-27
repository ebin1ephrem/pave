import { LETTERS, UNITS_PER_EM } from "./intro-letters";

/**
 * The landing intro's thread: one unbroken line that comes in from beyond the left edge of the screen,
 * runs around the outlines of P, A, V and E, and leaves beyond the right edge. Pure geometry; the
 * drawing is intro-play.ts.
 */

export interface Point {
  x: number;
  y: number;
}

/** A stretch of the thread. Contours stay behind as the trace; connectors go with the thread's tail. */
export interface Piece {
  kind: "connector" | "contour";
  /** For a contour: its letter's place in LETTERS, and its own place among that letter's contours. */
  letter: number;
  contour: number;
  points: Point[];
  /** How far along the whole thread it starts and ends. */
  from: number;
  to: number;
}

export interface Thread {
  pieces: Piece[];
  length: number;
}

/** The visible thread's length, as a share of the whole path. */
export const BODY_SHARE = 0.2;
/** How far beyond the screen's edges it starts and ends. */
export const BEYOND_PX = 40;
/** The weave of the long stretches: at most this high, and gone where they reach the letters. */
export const WAVE = { height: 10, length: 170 } as const;
const CURVE_STEPS = 12;
const WAVE_STEP_PX = 3;

/**
 * Where the thread joins each contour, and where it leaves after going all the way round: points of
 * the letter in font units, taken to the nearest point of its outline. With `leave` it runs on along
 * the outline to there, so that the connectors stay short and hardly cross a letter.
 */
const MID = -745;
const JOINS: readonly (readonly { join: Point; leave?: Point }[])[] = [
  [{ join: { x: 165, y: MID } }, { join: { x: 393, y: -1005 }, leave: { x: 984, y: -1005 } }],
  [{ join: { x: 316, y: MID } }, { join: { x: 550, y: -745 }, leave: { x: 893, y: -745 } }],
  [{ join: { x: 320, y: MID }, leave: { x: 1135, y: MID } }],
  [{ join: { x: 165, y: MID }, leave: { x: 1052, y: MID } }],
];

const distance = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y);
export const lengthOf = (points: readonly Point[]) => points.slice(1).reduce((sum, p, i) => sum + distance(points[i]!, p), 0);
const smooth = (t: number) => t * t * (3 - 2 * t);

function curve(a: Point, b: Point, c: Point, d: Point, steps: number): Point[] {
  return Array.from({ length: steps }, (_, i) => {
    const t = (i + 1) / steps;
    const u = 1 - t;
    const [k0, k1, k2, k3] = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
    return { x: k0 * a.x + k1 * b.x + k2 * c.x + k3 * d.x, y: k0 * a.y + k1 * b.y + k2 * c.y + k3 * d.y };
  });
}

/** A closed outline (M, L, C and Z, as in intro-letters.ts) as points; the last one is not the first again. */
export function outlinePoints(path: string): Point[] {
  const points: Point[] = [];
  for (const [, command, numbers] of path.matchAll(/([MLC])([^MLCZ]*)/g)) {
    const n = numbers!.trim().split(/\s+/).map(Number);
    const at = (i: number): Point => ({ x: n[i]!, y: n[i + 1]! });
    if (command === "C") points.push(...curve(points[points.length - 1]!, at(0), at(2), at(4), CURVE_STEPS));
    else points.push(at(0));
  }
  if (distance(points[0]!, points[points.length - 1]!) < 0.01) points.pop();
  return points;
}

/** The outline's nearest point to `to`, and the side of the outline it is on. */
function nearest(ring: readonly Point[], to: Point): { side: number; point: Point } {
  let best = { side: 0, point: ring[0]!, away: Infinity };
  ring.forEach((a, side) => {
    const b = ring[(side + 1) % ring.length]!;
    const [dx, dy] = [b.x - a.x, b.y - a.y];
    const t = Math.min(1, Math.max(0, ((to.x - a.x) * dx + (to.y - a.y) * dy) / (dx * dx + dy * dy)));
    const point = { x: a.x + dx * t, y: a.y + dy * t };
    const away = distance(point, to);
    if (away < best.away) best = { side, point, away };
  });
  return best;
}

/** All the way round from `join`, then on to `leave`, in the direction that makes that last part short. */
function lap(outline: readonly Point[], join: Point, leave?: Point): Point[] {
  const start = nearest(outline, join);
  const ring = [start.point, ...outline.slice(start.side + 1), ...outline.slice(0, start.side + 1)];
  if (!leave) return [...ring, start.point];
  const ways = [ring, [ring[0]!, ...ring.slice(1).reverse()]].map((way) => {
    const end = nearest(way, leave);
    return { way, on: [...way.slice(1, end.side + 1), end.point] };
  });
  const [a, b] = [ways[0]!, ways[1]!];
  const { way, on } = lengthOf([a.way[0]!, ...a.on]) <= lengthOf([b.way[0]!, ...b.on]) ? a : b;
  return [...way, way[0]!, ...on];
}

/** The direction of travel at a stretch's end or start. */
function heading(points: readonly Point[], at: "start" | "end"): Point {
  const [a, b] = at === "start" ? [points[0]!, points[1]!] : [points[points.length - 2]!, points[points.length - 1]!];
  const d = distance(a, b) || 1;
  return { x: (b.x - a.x) / d, y: (b.y - a.y) / d };
}

/** A curve that leaves in one direction of travel and arrives in another. */
function bend(a: Point, out: Point, b: Point, into: Point): Point[] {
  const reach = distance(a, b) * 0.45;
  return [a, ...curve(a, { x: a.x + out.x * reach, y: a.y + out.y * reach }, { x: b.x - into.x * reach, y: b.y - into.y * reach }, b, CURVE_STEPS)];
}

/** The weave from a letter's side out to beyond the screen's edge, starting level. */
function weave(from: Point, toX: number, width: number): Point[] {
  const span = Math.abs(toX - from.x);
  const length = Math.min(WAVE.length, width * 0.25);
  const height = Math.min(WAVE.height, width * 0.02);
  const steps = Math.max(2, Math.ceil(span / WAVE_STEP_PX));
  return Array.from({ length: steps + 1 }, (_, i) => {
    const away = (span * i) / steps;
    const x = from.x + Math.sign(toX - from.x) * away;
    return { x, y: from.y + height * smooth(Math.min(1, away / length)) * Math.sin((2 * Math.PI * away) / length) };
  });
}

/** The thread for a wordmark of this font size, its text starting at `x` on this baseline, on a screen this wide. */
export function makeThread({ x, baseline, size, width }: { x: number; baseline: number; size: number; width: number }): Thread {
  const unit = size / UNITS_PER_EM;
  const laps = LETTERS.flatMap((letter, l) =>
    letter.contours.map((path, c) => {
      const { join, leave } = JOINS[l]![c]!;
      const points = lap(outlinePoints(path), join, leave).map((p) => ({ x: x + (letter.x + p.x) * unit, y: baseline + p.y * unit }));
      return { letter: l, contour: c, points };
    }),
  );
  const level: Point = { x: 1, y: 0 };
  const middle = baseline + MID * unit;
  const lead = size * 0.3;
  const first = laps[0]!.points;
  const last = laps[laps.length - 1]!.points;
  const near = { x: first[0]!.x - lead, y: middle };
  const far = { x: last[last.length - 1]!.x + lead, y: middle };

  const pieces: Piece[] = [];
  let along = 0;
  const add = (kind: Piece["kind"], points: Point[], letter = -1, contour = -1) => {
    const from = along;
    along += lengthOf(points);
    pieces.push({ kind, letter, contour, points, from, to: along });
  };
  add("connector", [...weave(near, -BEYOND_PX, width).reverse(), ...bend(near, level, first[0]!, heading(first, "start")).slice(1)]);
  laps.forEach(({ letter, contour, points }, i) => {
    add("contour", points, letter, contour);
    const next = laps[i + 1]?.points;
    if (next) add("connector", bend(points[points.length - 1]!, heading(points, "end"), next[0]!, heading(next, "start")));
  });
  add("connector", [...bend(last[last.length - 1]!, heading(last, "end"), far, level), ...weave(far, width + BEYOND_PX, width).slice(1)]);
  return { pieces, length: along };
}

/** The points of a stretch between two distances along the thread; empty when it has none there. */
export function between({ points, from, to }: Piece, start: number, end: number): Point[] {
  if (end <= from || start >= to) return [];
  const out: Point[] = [];
  let at = from;
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1]!, points[i]!];
    const step = distance(a, b);
    const next = at + step;
    if (step && next > start && at < end) {
      const place = (d: number): Point => ({ x: a.x + ((b.x - a.x) * d) / step, y: a.y + ((b.y - a.y) * d) / step });
      if (!out.length) out.push(place(Math.max(0, start - at)));
      out.push(place(Math.min(step, end - at)));
    }
    at = next;
  }
  return out;
}

/**
 * What is on screen when a share `t` of the thread's time has passed: the moving body from tail to
 * head, and the traced part of each contour. At 1 the tail has left as well, so only the contours remain.
 */
export function threadAt(thread: Thread, t: number): { tail: number; head: number; body: Piece[]; traced: Piece[] } {
  const body = thread.length * BODY_SHARE;
  const front = t * (thread.length + body);
  const tail = t >= 1 ? thread.length : Math.min(thread.length, Math.max(0, front - body));
  const head = Math.min(thread.length, front);
  return {
    tail,
    head,
    body: tail < head ? thread.pieces.filter((p) => p.to > tail && p.from < head) : [],
    traced: thread.pieces.filter((p) => p.kind === "contour" && p.from < head),
  };
}
