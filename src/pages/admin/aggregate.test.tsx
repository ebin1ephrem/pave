import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { DIMENSIONS } from "../../../framework/schema";
import type { StartupResult } from "@/manager/results";
import { AggregateView } from "./aggregate";

/** A startup with a Benchmark score in every dimension, and nothing about research consent. */
function startup(n: number, tenant: string, stage: number): StartupResult {
  const dims = Object.fromEntries(DIMENSIONS.map((d) => [d.code, { finalStage: stage }]));
  return {
    enrollmentId: `e${n}`,
    startupId: `s${n}`,
    name: `Startup Name ${n}`,
    sector: null,
    programId: "p1",
    programName: "Program Name",
    checkpointSetup: "full",
    tenantId: tenant,
    tenantName: `Tenant Name ${tenant}`,
    enrollmentStatus: "active",
    checkpoints: { benchmark: { dims } },
  } as unknown as StartupResult;
}

const FIVE = [startup(1, "t1", 2), startup(2, "t1", 3), startup(3, "t2", 3), startup(4, "t2", 4), startup(5, "t2", 5)];
const render = (startups: StartupResult[]) =>
  renderToStaticMarkup(
    <MemoryRouter>
      <AggregateView startups={startups} cpLabel={(t) => t[0]!.toUpperCase() + t.slice(1)} />
    </MemoryRouter>,
  );
const statValue = (html: string, label: string) => new RegExp(`${label}</p>[\\s\\S]*?>(\\d+)<`).exec(html)?.[1];

describe("the admin Aggregate page", () => {
  it("includes a startup with no research answer: every startup it is given counts", () => {
    const html = render(FIVE);
    expect(statValue(html, "Startups included")).toBe("5");
    expect(statValue(html, "Tenants represented")).toBe("2");
    // Five startups reach the smallest group shown, so the Benchmark distribution is visible.
    expect(html).toContain("Distribution of final stages at Benchmark");
    expect(html).not.toContain("Not included");
  });

  it("stays anonymised: no startup, program or tenant name appears", () => {
    const html = render(FIVE);
    expect(html).not.toContain("Startup Name");
    expect(html).not.toContain("Program Name");
    expect(html).not.toContain("Tenant Name");
  });

  it("still hides a group smaller than five", () => {
    const html = render(FIVE.slice(0, 4));
    expect(html).not.toContain("Distribution of final stages at Benchmark");
    expect(html).toContain("Fewer than 5 startups have submitted this checkpoint");
  });

  it("no longer filters by founder opt-in, and says what it covers", () => {
    const page = readFileSync("src/pages/admin/aggregate.tsx", "utf8");
    const results = readFileSync("src/manager/results.ts", "utf8");
    expect(page).not.toMatch(/opted in|opt-in|researchOptIns/i);
    expect(results).not.toMatch(/research_opt_in|researchOptIns/);
    expect(page).toContain("It covers startups in programs that have agreed to anonymised research use.");
  });
});
