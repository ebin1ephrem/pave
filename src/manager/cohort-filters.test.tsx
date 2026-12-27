import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DIMENSIONS } from "../../framework/schema";
import { cohortView, filterCohort, NoMatchesStatus } from "./cohort-filters";
import type { StartupResult } from "./results";

/** A startup with every dimension at `stage` at Benchmark (or nothing submitted when stage is null). */
function startup(name: string, sector: string | null, stage: number | null): StartupResult {
  const dims = stage === null ? undefined : Object.fromEntries(DIMENSIONS.map((d) => [d.code, { finalStage: stage }]));
  return { enrollmentId: `e-${name}`, name, sector, checkpoints: { benchmark: dims ? { dims } : undefined } } as unknown as StartupResult;
}

const cohort = [startup("Alpha", "Agritech", 2), startup("Beta", "Fintech", 5), startup("Gamma", "agritech ", null)];

describe("Cohort filters", () => {
  it("shows the no-matches message when the filters match no startups", () => {
    // Scale band (Stages 7 to 9): nobody here has reached it.
    const rows = filterCohort(cohort, "benchmark", ["Scale"], []);
    expect(rows).toEqual([]);
    expect(cohortView(cohort.length, rows.length)).toBe("no-matches");

    // A band and a sector that never meet: Validate is only Beta, who is in fintech.
    const crossed = filterCohort(cohort, "benchmark", ["Validate"], ["agritech"]);
    expect(cohortView(cohort.length, crossed.length)).toBe("no-matches");

    const html = renderToStaticMarkup(<NoMatchesStatus show onClear={() => {}} />);
    expect(html).toContain('role="status"');
    expect(html).toContain("No startups match these filters.");
    expect(html).toMatch(/<button[^>]*type="button"[^>]*>Clear filters<\/button>/);
  });

  it("Clear filters restores every row: with no band or sector chosen, nothing is filtered out", () => {
    expect(filterCohort(cohort, "benchmark", [], []).map((s) => s.name)).toEqual(["Alpha", "Beta", "Gamma"]);
    expect(cohortView(cohort.length, cohort.length)).toBe("grid");
  });

  it("keeps the live region on the page, empty, while there are matches, so the message is announced when it appears", () => {
    const html = renderToStaticMarkup(<NoMatchesStatus show={false} onClear={() => {}} />);
    expect(html).toBe('<div role="status" aria-live="polite"></div>');
  });

  it("a program with no startups still gets its own empty state, not the no-matches message", () => {
    expect(cohortView(0, 0)).toBe("no-startups");
  });

  it("filters as before: band by average stage at the checkpoint, sector ignoring case and spaces", () => {
    expect(filterCohort(cohort, "benchmark", ["Explore"], []).map((s) => s.name)).toEqual(["Alpha"]);
    expect(filterCohort(cohort, "benchmark", [], ["agritech"]).map((s) => s.name)).toEqual(["Alpha", "Gamma"]);
  });
});
