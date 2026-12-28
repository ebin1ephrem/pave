/**
 * The dots of the home page's ending (src/site/motion/closing-dots.ts): where they stand behind the questions,
 * over the card, and how they fly. Seeded, no DOM.
 */
import { prng } from "./problem-dots-geometry";
import { CORNER } from "./closing-passage";

const SEED = 11;

/** The dots behind the questions. */
export const FIELD_COUNT = 397;
/** On touch and small screens, 60% as many. */
export const FIELD_COUNT_SMALL = 238;
/** Dots in rows this far apart leave no gap at this radius (px). */
export const COVER = (step: number) => step / Math.sqrt(3) + 0.6;

export interface Field {
  count: number;
  /** Behind the questions, in shares of the window. */
  rest: Float32Array;
  radius: Float32Array;
  alpha: Float32Array;
  phase: Float32Array;
  /** 0 to 1: when each sets off. */
  stagger: Float32Array;
}

export function makeField(seed = SEED, count: number = FIELD_COUNT): Field {
  const r = prng(seed);
  // Spread evenly: one to a cell of a loose grid, in a shuffled order.
  const across = Math.ceil(Math.sqrt(count * 1.6));
  const down = Math.ceil(count / across);
  const cells = Array.from({ length: across * down }, (_, i) => i);
  for (let i = cells.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [cells[i], cells[j]] = [cells[j]!, cells[i]!];
  }
  const each = (make: (i: number) => number) => Float32Array.from({ length: count }, (_, i) => make(i));
  const rest = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    rest[i * 2] = ((cells[i]! % across) + r()) / across;
    rest[i * 2 + 1] = (Math.floor(cells[i]! / across) + r()) / down;
  }
  return { count, rest, radius: each(() => 1.3 + 1.5 * r()), alpha: each(() => 0.22 + 0.4 * r()), phase: Float32Array.from({ length: count * 2 }, () => r() * 2 * Math.PI), stagger: each(() => r()) };
}

/** Gathered, dots stand this far inside the card's edge, and about this far apart along it (px). */
export const INSET = 6;
const ALONG_EDGE = 22;

/** Where the same dots stand on a card of this size, from its middle (px): a line of them round its edge, the
 *  rest in even rows inside. At `cover` (px) they leave no gap. */
export function makeTargets(width: number, height: number, count = FIELD_COUNT): { places: Float32Array; cover: number } {
  const [w, h, corner] = [width / 2 - INSET, height / 2 - INSET, CORNER - INSET];
  const [flat, side, turn] = [2 * (w - corner), 2 * (h - corner), (corner * Math.PI) / 2];
  const round = 2 * (flat + side) + 4 * turn;
  const edge = Math.min(Math.round(round / ALONG_EDGE), Math.floor(count / 2));
  const places: number[] = [];
  for (let i = 0; i < edge; i++) {
    // Along the top from its left end, then round, a quarter at a time.
    let at = (i / edge) * round;
    let quarter = 0;
    for (;;) {
      const straight = quarter % 2 ? side : flat;
      if (at < straight + turn || quarter === 3) {
        const [a, b] = quarter % 2 ? [h, w] : [w, h];
        const angle = Math.max(0, at - straight) / corner;
        // On this quarter's own axes: along it, and out from the middle.
        const along = -(a - corner) + Math.min(at, straight) + corner * Math.sin(angle);
        const out = b - corner + corner * Math.cos(angle);
        places.push(...[[along, -out], [out, along], [-along, out], [-out, -along]][quarter]!);
        break;
      }
      at -= straight + turn;
      quarter++;
    }
  }
  const inner = count - edge;
  const rows = Math.max(1, Math.round(Math.sqrt((inner * h) / w)));
  const down = (2 * h) / (rows + 1);
  for (let j = 0, left = inner; j < rows; j++) {
    const n = Math.round(left / (rows - j));
    left -= n;
    // Every other row stands half a place along.
    const step = (2 * w) / (n + 0.5);
    for (let i = 0; i < n; i++) places.push(-w + step * (i + (j % 2 ? 1 : 0.5)), -h + down * (j + 1));
  }
  const across = (2 * w) / (Math.floor(inner / rows) + 0.5);
  return { places: Float32Array.from(places), cover: Math.hypot(across, down) * 0.62 };
}

/** The card's dots, this far apart (px). */
export const CARD_STEP = 17;
export interface CardDots {
  count: number;
  /** On the card, from its middle (px). */
  places: Float32Array;
  /** Where each has flown to, from the same middle. */
  flown: Float32Array;
  radius: Float32Array;
  stagger: Float32Array;
  phase: Float32Array;
  /** The one the view goes into: the nearest to the middle, which hardly moves. */
  star: number;
}

export function makeCardDots(width: number, height: number, seed = SEED + 1): CardDots {
  const r = prng(seed);
  const row = CARD_STEP * (Math.sqrt(3) / 2);
  // Dots stand inside the edge, so that at rest they stay under the card.
  const edge = 6;
  const [w, h] = [width / 2 - edge, height / 2 - edge];
  const places: number[] = [];
  const rows = Math.floor(h / row);
  for (let j = -rows - 1; j <= rows + 1; j++) {
    const y = Math.max(-h, Math.min(h, j * row));
    const shift = j % 2 ? CARD_STEP / 2 : 0;
    const columns = Math.ceil(w / CARD_STEP) + 1;
    for (let i = -columns; i <= columns; i++) {
      const x = Math.max(-w, Math.min(w, i * CARD_STEP + shift));
      if (Math.abs(i * CARD_STEP + shift) > w + CARD_STEP) continue;
      const [cx, cy] = [Math.abs(x) - (w - CORNER + edge), Math.abs(y) - (h - CORNER + edge)];
      if (cx > 0 && cy > 0 && Math.hypot(cx, cy) > CORNER - edge) continue;
      places.push(x, y);
    }
  }
  // Along the round corners, which the rows do not meet.
  for (const [sx, sy] of [[1, 1], [-1, 1], [-1, -1], [1, -1]] as const)
    for (const turn of [15, 45, 75]) {
      const a = (turn * Math.PI) / 180;
      places.push(sx * (w - CORNER + edge + (CORNER - edge) * Math.cos(a)), sy * (h - CORNER + edge + (CORNER - edge) * Math.sin(a)));
    }
  const count = places.length / 2;
  let star = 0;
  for (let i = 1; i < count; i++) if (Math.hypot(places[i * 2]!, places[i * 2 + 1]!) < Math.hypot(places[star * 2]!, places[star * 2 + 1]!)) star = i;
  const flown = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    const [x, y] = [places[i * 2]!, places[i * 2 + 1]!];
    const out = Math.atan2(y * 1.6 + (r() - 0.5) * 160, x + (r() - 0.5) * 220);
    const far = 90 + 560 * r() ** 1.4;
    flown[i * 2] = x * 1.25 + far * Math.cos(out);
    flown[i * 2 + 1] = y * 1.35 + far * Math.sin(out);
  }
  [flown[star * 2], flown[star * 2 + 1]] = [places[star * 2]!, places[star * 2 + 1]!];
  const each = (make: () => number) => Float32Array.from({ length: count }, make);
  const radius = each(() => 1.6 + 2.6 * r());
  radius[star] = STAR;
  return { count, places: Float32Array.from(places), flown, radius, stagger: each(() => r()), phase: Float32Array.from({ length: count * 2 }, () => r() * 2 * Math.PI), star };
}
/** That one's radius (px) once it stands alone. */
export const STAR = 4.4;
/** How much the view grows for it to cover a window whose half diagonal is `reach`. */
export const zoomTo = (reach: number) => (reach * 1.15) / STAR;
