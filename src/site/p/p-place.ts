/**
 * Where P stands: pure geometry, in viewport pixels, so it can be tested without a browser.
 *
 * P stands beside its anchor (left or right of it, top edges level) or on the anchor's top edge
 * (feet on the border). The spot is clamped 16px inside the viewport on the free axis; on the axis
 * that sets the side, a spot that needs clamping has no room, and the next side is tried: the
 * beat's side, then the opposite one, then the top edge, then below the anchor. A spot is good only
 * if neither P nor its speech bubble covers any box to avoid (the anchor, the section's text and
 * controls, the site header and the back-to-top button). The bubble goes to whichever side of P has
 * room, left first. No good spot: null (P hides for that beat).
 */
export interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}
export type PSide = "left" | "right" | "top";
type Candidate = PSide | "below";

export interface PSpot {
  x: number;
  y: number;
  side: Candidate;
  bubble: "left" | "right";
}

export const P_MARGIN = 16;
/** Space between P and its anchor, and between P and its bubble. */
export const P_GAP = 12;
export const P_BUBBLE_GAP = 8;
/** Below an anchor the gap is smaller: under the pinned climb's text column the room is tight. */
export const P_GAP_BELOW = 4;
/** How far P's feet sit above the bottom of its box (the ground shadow is below them). */
export const P_FEET_INSET = 7;

const right = (r: Rect) => r.left + r.width;
const bottom = (r: Rect) => r.top + r.height;
export const overlaps = (a: Rect, b: Rect) => a.left < right(b) && b.left < right(a) && a.top < bottom(b) && b.top < bottom(a);
const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), Math.max(lo, hi));

const ORDER: Record<PSide, Candidate[]> = {
  left: ["left", "right", "top", "below"],
  right: ["right", "left", "top", "below"],
  top: ["top", "left", "right", "below"],
};

export function placeP({
  anchor,
  side,
  avoid,
  viewport,
  p,
  bubble,
}: {
  anchor: Rect;
  side: PSide;
  avoid: readonly Rect[];
  viewport: { width: number; height: number };
  p: { width: number; height: number };
  bubble: { width: number; height: number };
}): PSpot | null {
  const minX = P_MARGIN;
  const maxX = viewport.width - P_MARGIN - p.width;
  const minY = P_MARGIN;
  const maxY = viewport.height - P_MARGIN - p.height;

  for (const candidate of ORDER[side]) {
    let x: number;
    let y: number;
    if (candidate === "left" || candidate === "right") {
      x = candidate === "left" ? anchor.left - P_GAP - p.width : right(anchor) + P_GAP;
      if (x < minX || x > maxX) continue;
      y = clamp(anchor.top, minY, maxY);
    } else {
      y = candidate === "top" ? anchor.top - p.height + P_FEET_INSET : bottom(anchor) + P_GAP_BELOW;
      if (y < minY || y > maxY) continue;
      // On the top edge, stand near its right end; below, near its left end.
      x = clamp(candidate === "top" ? right(anchor) - p.width - 24 : anchor.left, minX, maxX);
    }
    // P's own box, without the strip below its feet (on a top edge the feet touch the border).
    const body: Rect = { left: x, top: y, width: p.width, height: p.height - P_FEET_INSET };
    if (avoid.some((box) => overlaps(body, box))) continue;
    for (const place of ["left", "right"] as const) {
      const bx = place === "left" ? x - P_BUBBLE_GAP - bubble.width : x + p.width + P_BUBBLE_GAP;
      const box: Rect = { left: bx, top: y, width: bubble.width, height: bubble.height };
      if (bx < P_MARGIN || right(box) > viewport.width - P_MARGIN || bottom(box) > viewport.height - P_MARGIN) continue;
      if (avoid.some((a) => overlaps(box, a))) continue;
      return { x, y, side: candidate, bubble: place };
    }
  }
  return null;
}

/** Where P's eyes turn to look at the anchor from a spot: pupil offsets, at most 6 across and 6 down. */
export function lookAt(spot: { x: number; y: number }, p: { width: number; height: number }, anchor: Rect) {
  const eye = { x: spot.x + p.width * 0.62, y: spot.y + p.height * 0.33 };
  const target = { x: anchor.left + anchor.width / 2, y: anchor.top + Math.min(anchor.height / 2, 120) };
  const dx = target.x - eye.x;
  const dy = target.y - eye.y;
  const length = Math.hypot(dx, dy) || 1;
  return { x: Math.round((6 * dx) / length), y: Math.round((6 * dy) / length) };
}
