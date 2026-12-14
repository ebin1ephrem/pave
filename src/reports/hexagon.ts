import { DIMENSIONS, type DimensionCode } from "../../framework/schema";

/**
 * Geometry for the hexagon chart of the six dimension stages (docs/hexagon-chart-spec.md). Pure:
 * no drawing here, so it can be tested on its own.
 *
 * One spoke per dimension, in DIMENSIONS order, starting at the top and going clockwise. One unit
 * is one stage, so Stage 9 sits on the outer corner. Coordinates are screen coordinates: y grows
 * downward. The area of the shape is never computed: it is not a score.
 */

export const SPOKES: readonly DimensionCode[] = DIMENSIONS.map((d) => d.code);
export const MAX_STAGE = 9;

/** Exact cosine and sine of 90° − 60° × i, so the top and bottom spokes land exactly on x = cx. */
const COS = [0, Math.sqrt(3) / 2, Math.sqrt(3) / 2, 0, -Math.sqrt(3) / 2, -Math.sqrt(3) / 2];
const SIN = [1, 0.5, -0.5, -1, -0.5, 0.5];

function checkSpoke(i: number): void {
  if (!Number.isInteger(i) || i < 0 || i >= SPOKES.length) throw new Error(`Spoke must be a whole number from 0 to 5, not ${i}.`);
}

function checkStage(stage: number): void {
  if (!Number.isInteger(stage) || stage < 1 || stage > MAX_STAGE) throw new Error(`Stage must be a whole number from 1 to 9, not ${stage}.`);
}

/** Angle of spoke i in radians: 90° − 60° × i. */
export function spokeAngle(i: number): number {
  checkSpoke(i);
  return ((90 - 60 * i) * Math.PI) / 180;
}

/** Where `distance` units along spoke i fall. Used for the stage points and for the gridlines. */
function along(i: number, distance: number, cx: number, cy: number, unit: number): [number, number] {
  return [cx + distance * unit * COS[i]!, cy - distance * unit * SIN[i]!];
}

/** The point for a final stage (1 to 9, whole numbers only) on spoke i. */
export function point(i: number, stage: number, cx: number, cy: number, unit: number): [number, number] {
  checkSpoke(i);
  checkStage(stage);
  return along(i, stage, cx, cy, unit);
}

/** The result shape: one point per spoke, in DIMENSIONS order. The caller closes it when drawing. */
export function polygon(stages: number[], cx: number, cy: number, unit: number): [number, number][] {
  if (stages.length !== SPOKES.length) throw new Error(`Expected 6 stages, one per dimension, not ${stages.length}.`);
  return stages.map((s, i) => point(i, s, cx, cy, unit));
}

/** A gridline hexagon at radius r units (1 to 9). */
export function ring(r: number, cx: number, cy: number, unit: number): [number, number][] {
  return SPOKES.map((_, i) => along(i, r, cx, cy, unit));
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** True when the box keeps at least `clearance` away from every point (each drawn as a dot). */
export function clearOfPoints(box: Box, points: readonly [number, number][], clearance: number): boolean {
  return points.every(([px, py]) => {
    const dx = Math.max(box.x - px, 0, px - (box.x + box.w));
    const dy = Math.max(box.y - py, 0, py - (box.y + box.h));
    return Math.hypot(dx, dy) >= clearance;
  });
}

/**
 * Where to put a stage number beside the Customer spoke: the left side by default, the right side
 * when a point is in the way on the left, or nowhere when both sides are taken. The ring itself
 * still marks the stage.
 */
export function numberSide(left: Box, right: Box, points: readonly [number, number][], clearance: number): "left" | "right" | null {
  if (clearOfPoints(left, points, clearance)) return "left";
  if (clearOfPoints(right, points, clearance)) return "right";
  return null;
}

/**
 * The final stages in spoke order, or null when the chart must not be drawn: a dimension is
 * missing, or its stage is not a whole number from 1 to 9.
 */
export function chartStages(dimensions: readonly { code: DimensionCode; stage: number }[]): number[] | null {
  const byCode = new Map(dimensions.map((d) => [d.code, d.stage]));
  const stages = SPOKES.map((code) => byCode.get(code));
  return stages.every((s): s is number => typeof s === "number" && Number.isInteger(s) && s >= 1 && s <= MAX_STAGE) ? stages : null;
}
