import { describe, expect, it } from "vitest";
import { DIMENSIONS } from "../../framework/schema";
import { chartStages, point, polygon, ring, SPOKES, spokeAngle } from "./hexagon";

const close = (a: [number, number], b: [number, number]) => {
  expect(a[0]).toBeCloseTo(b[0], 9);
  expect(a[1]).toBeCloseTo(b[1], 9);
};

describe("hexagon geometry", () => {
  it("1. Customer at Stage 9 sits straight above the centre", () => {
    expect(point(0, 9, 0, 0, 1)).toEqual([0, -9]);
  });

  it("2. Moat at Stage 9 sits straight below the centre", () => {
    close(point(3, 9, 0, 0, 1), [0, 9]);
  });

  it("3. every stage on every spoke is stage × unit from the centre", () => {
    const [cx, cy, unit] = [40, 25, 3.5];
    for (let i = 0; i < 6; i++)
      for (let s = 1; s <= 9; s++) {
        const [x, y] = point(i, s, cx, cy, unit);
        expect(Math.hypot(x - cx, y - cy)).toBeCloseTo(s * unit, 9);
      }
  });

  it("4. all six stages at 9 give the outer hexagon, with sides of 9 units", () => {
    const pts = polygon([9, 9, 9, 9, 9, 9], 0, 0, 1);
    pts.forEach((p, i) => {
      const q = pts[(i + 1) % 6]!;
      expect(Math.hypot(q[0] - p[0], q[1] - p[1])).toBeCloseTo(9, 9);
    });
    pts.forEach((p, i) => close(p, ring(9, 0, 0, 1)[i]!));
  });

  it("5. polygon returns 6 points, in DIMENSIONS order", () => {
    expect(SPOKES).toEqual(DIMENSIONS.map((d) => d.code));
    expect(SPOKES).toEqual(["CUS", "PRD", "BIZ", "MOT", "TEA", "CAP"]);
    const stages = [1, 4, 3, 2, 1, 2];
    const pts = polygon(stages, 10, 10, 2);
    expect(pts).toHaveLength(6);
    pts.forEach((p, i) => expect(p).toEqual(point(i, stages[i]!, 10, 10, 2)));
    // Clockwise from the top: Product is up and to the right, Capital up and to the left.
    expect(pts[1]![0]).toBeGreaterThan(10);
    expect(pts[5]![0]).toBeLessThan(10);
  });

  it("6. out-of-range input throws", () => {
    for (const bad of [0, 10, 2.5, Number.NaN]) {
      expect(() => point(0, bad, 0, 0, 1)).toThrow(/Stage must be a whole number from 1 to 9/);
      expect(() => polygon([1, 2, 3, 4, 5, bad], 0, 0, 1)).toThrow();
    }
    expect(() => polygon([1, 2, 3], 0, 0, 1)).toThrow(/Expected 6 stages/);
    expect(() => point(6, 1, 0, 0, 1)).toThrow(/Spoke/);
  });
});

describe("spokeAngle and chartStages", () => {
  it("angles run 90° − 60° × i", () => {
    expect(spokeAngle(0)).toBeCloseTo(Math.PI / 2, 12);
    expect(spokeAngle(3)).toBeCloseTo(-Math.PI / 2, 12);
  });

  it("puts stages in spoke order whatever order they arrive in", () => {
    const dims = [...DIMENSIONS].reverse().map((d, i) => ({ code: d.code, stage: i + 1 }));
    expect(chartStages(dims)).toEqual([6, 5, 4, 3, 2, 1]);
  });

  it("returns null, so the chart is skipped, when a stage is missing or out of range", () => {
    const ok = DIMENSIONS.map((d) => ({ code: d.code, stage: 3 }));
    expect(chartStages(ok.slice(0, 5))).toBeNull();
    expect(chartStages(ok.map((d, i) => (i === 2 ? { ...d, stage: 0 } : d)))).toBeNull();
    expect(chartStages(ok.map((d, i) => (i === 2 ? { ...d, stage: 10 } : d)))).toBeNull();
    expect(chartStages(ok.map((d, i) => (i === 2 ? { ...d, stage: 4.5 } : d)))).toBeNull();
  });
});
