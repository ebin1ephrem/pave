import { describe, expect, it } from "vitest";
import { DIMENSIONS } from "../../../framework/schema";
import { COHORT_RESULTS, COHORT_SOURCE } from "../cohort-results-content";
import { COHORT_GRID, COHORT_GRID_COLUMNS } from "./cohort-grid-data";

// Works the page's four figures out from the grid's own rows: a real table put there later is checked too.
const cells = COHORT_GRID.flatMap((row) => row.benchmark.map((from, d) => ({ row: row.name, d, from, to: row.endline[d]! })));
const mean = (stages: number[]) => (stages.reduce((sum, n) => sum + n, 0) / stages.length).toFixed(2);
const advancedOn = (d: number) => cells.filter((c) => c.d === d && c.to > c.from).length;

describe("the cohort grid's data", () => {
  it("is nine startups by the framework's six dimensions, every stage from 1 to 9 at both checkpoints", () => {
    expect(COHORT_GRID.map((r) => r.name)).toEqual([..."ABCDEFGHI"].map((letter) => `Startup ${letter}`));
    expect(COHORT_SOURCE).toContain("nine startups");
    expect(COHORT_GRID_COLUMNS).toEqual(DIMENSIONS.map((d) => d.code));
    expect(cells).toHaveLength(54);
    for (const row of COHORT_GRID) expect([row.benchmark.length, row.endline.length], row.name).toEqual([6, 6]);
    for (const c of cells) for (const stage of [c.from, c.to]) expect(Number.isInteger(stage) && stage >= 1 && stage <= 9, `${c.row} ${c.d}`).toBe(true);
  });

  it("gives exactly the four figures on the page", () => {
    const customer = COHORT_GRID_COLUMNS.indexOf("CUS");
    const declined = COHORT_GRID_COLUMNS.filter((_, d) => cells.some((c) => c.d === d && c.to < c.from)).length;
    expect(COHORT_RESULTS.map((r) => r.value)).toEqual([
      `${mean(cells.map((c) => c.from))} → ${mean(cells.map((c) => c.to))}`,
      `${cells.filter((c) => c.to > c.from).length} of ${cells.length}`,
      `${advancedOn(customer)} of ${COHORT_GRID.length}`,
      String(declined),
    ]);
    // "Startups advanced on Customer, the largest move": in how many moved, and in how far.
    const moved = COHORT_GRID_COLUMNS.map((_, d) => cells.filter((c) => c.d === d).reduce((sum, c) => sum + c.to - c.from, 0));
    COHORT_GRID_COLUMNS.forEach((_, d) => {
      if (d === customer) return;
      expect(advancedOn(d)).toBeLessThan(advancedOn(customer));
      expect(moved[d]!).toBeLessThan(moved[customer]!);
    });
  });
});
