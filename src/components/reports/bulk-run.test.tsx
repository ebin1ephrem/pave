import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { checkpointLabel, type Checkpoint } from "@/founder/api";
import { computeEnrollment } from "@/manager/compute";
import type { StartupResult } from "@/manager/results";
import { BulkRun } from "./bulk-run";

const cp: Checkpoint = { id: "cp-benchmark", type: "benchmark", status: "submitted", submitted_at: "2026-11-01T09:00:00Z" };
const startup = (name: string): StartupResult => ({
  ...computeEnrollment({ checkpoints: [cp], data: { "cp-benchmark": { responses: [], evidence: [] } }, scores: [], overrides: [] }),
  enrollmentId: `e-${name}`, startupId: `s-${name}`, name, sector: null, programId: "p", programName: "Cohort",
  tenantId: "t", tenantName: "Incubator", enrollmentStatus: "active", checkpointSetup: "evaluation",
});

const render = (label: string) =>
  renderToStaticMarkup(
    <BulkRun
      startups={[startup("A"), startup("B")]}
      type="benchmark"
      label={label}
      existing={new Set()}
      filtered={false}
      disabled={false}
      onRunning={() => {}}
      onStored={() => {}}
      onCohort={() => {}}
    />,
  );

describe("BulkRun", () => {
  it("uses the program's name for the checkpoint: an Evaluation-only program never sees Benchmark", () => {
    const html = render(checkpointLabel("benchmark", "evaluation"));
    expect(html).toContain("One Evaluation profile for each of the 2 startups");
    expect(html).toContain("not submitted the Evaluation");
    expect(html).not.toMatch(/Benchmark|Midline|Endline/);
  });

  it("still says Benchmark in a program that runs more than one checkpoint", () => {
    expect(render(checkpointLabel("benchmark", "full"))).toContain("One Benchmark profile");
  });
});
