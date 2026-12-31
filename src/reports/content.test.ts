import { describe, expect, it } from "vitest";
import type { Checkpoint, CheckpointData, EvidenceRow } from "@/founder/api";
import { computeEnrollment, type StoredOverride, type StoredScore } from "@/manager/compute";
import { draftPlan } from "@/manager/plan";
import type { StartupResult } from "@/manager/results";
import { FRAMEWORK_VERSION } from "@/scoring/framework";
import { cohortSummary, reportCode, sentences, startupProfile } from "./content";

const cp = (type: Checkpoint["type"], status: Checkpoint["status"] = "submitted"): Checkpoint => ({ id: `cp-${type}`, type, status, submitted_at: "2026-11-01T09:00:00Z" });
const ev = (checkpoint: string, question_id: string, evidence_type: string, dimension: EvidenceRow["dimension"]): EvidenceRow => ({
  id: `${checkpoint}-${evidence_type}`, checkpoint_id: checkpoint, kind: "link", url: "https://example.org", storage_path: null, file_name: null,
  evidence_type, dimension, question_id, review_status: "accepted", review_note: null,
});
const bench: CheckpointData = {
  responses: [{ question_id: "prd.testing_done", option_id: "measured", narrative: null, carry_status: null }],
  // Product Stage 4 on a test report, with Stages 2 and 3 proven too, so no stage below it is unproven.
  evidence: [
    ev("cp-benchmark", "prd.build_plan", "design_document", "PRD"),
    ev("cp-benchmark", "prd.what_exists", "demo_media", "PRD"),
    ev("cp-benchmark", "prd.testing_done", "test_report", "PRD"),
  ],
};
const wrap = (computed: ReturnType<typeof computeEnrollment>, name = "Alpha"): StartupResult => ({
  ...computed, enrollmentId: `e-${name}`, startupId: `s-${name}`, name, sector: null, programId: "p", programName: "Cohort 1", checkpointSetup: "full",
  tenantId: "t", tenantName: "Sample incubator", enrollmentStatus: "active",
});

describe("startupProfile", () => {
  it("gives stage, band, bullets, evidence relied on, missing proof and 3-4 next actions per dimension", () => {
    const s = wrap(computeEnrollment({ checkpoints: [cp("benchmark")], data: { "cp-benchmark": bench }, scores: [], overrides: [] }));
    const p = startupProfile(s, "benchmark", null);
    expect(p.dimensions).toHaveLength(6);
    const prd = p.dimensions.find((d) => d.code === "PRD")!;
    expect(prd).toMatchObject({ stage: 4, band: "Validate", confidence: "High", adjusted: false });
    expect(prd.reliedOn).toEqual(["Test report, accepted"]);
    expect(prd.rationale.length).toBeGreaterThan(0);
    for (const d of p.dimensions) {
      expect(d.nextActions.length).toBeGreaterThanOrEqual(1);
      expect(d.nextActions.length).toBeLessThanOrEqual(4);
      for (const a of d.nextActions) expect(a).not.toMatch(/\d{4}-\d{2}-\d{2}|by \w+ \d/);
    }
    expect(p.dimensions.find((d) => d.code === "CUS")!.nextActions).toHaveLength(4);
    expect(p.delta).toBeNull();
    expect(p.bottleneck).toBe("Customer");
  });

  it("states a manager override first and shows the adjusted stage", () => {
    const first = computeEnrollment({ checkpoints: [cp("benchmark")], data: { "cp-benchmark": bench }, scores: [], overrides: [] });
    const scores: StoredScore[] = first.toInsert.map((r, i) => ({ id: `s${i}`, ...r, framework_version: FRAMEWORK_VERSION, computed_at: "2026-11-02T00:00:00Z" })) as StoredScore[];
    const override: StoredOverride = {
      id: "o", score_id: scores.find((x) => x.dimension === "PRD")!.id, checkpoint_id: "cp-benchmark", dimension: "PRD",
      manager_stage: 5, justification: "Retest logs shown on the call show fewer failures across two versions.", author: "m", created_at: "2026-11-03T00:00:00Z",
    };
    const s = wrap(computeEnrollment({ checkpoints: [cp("benchmark")], data: { "cp-benchmark": bench }, scores, overrides: [override] }));
    const prd = startupProfile(s, "benchmark", null).dimensions.find((d) => d.code === "PRD")!;
    expect(prd.stage).toBe(5);
    expect(prd.adjusted).toBe(true);
    expect(prd.rationale[0]).toMatch(/^Adjusted by the program manager from Stage 4 to Stage 5: Retest logs/);
  });

  it("puts open plan actions first in next actions", () => {
    const s = wrap(computeEnrollment({ checkpoints: [cp("benchmark")], data: { "cp-benchmark": bench }, scores: [], overrides: [] }));
    const plan = {
      id: "pl", checkpoint_id: "cp-benchmark", success_statement: "", target_date: null,
      actions: [{ id: "a", dimension: "CUS" as const, action: "Interview ten dairy co-operatives.", proof: "Interview log", owner: "Asha", evidence_type: null, question_id: null, due_date: "2027-01-01", position: 0, status: "open" as const, done_at: null, proof_url: null, proof_storage_path: null, proof_file_name: null, evidence_id: null }],
    };
    const cus = startupProfile(s, "benchmark", plan).dimensions.find((d) => d.code === "CUS")!;
    expect(cus.nextActions[0]).toBe("Interview ten dairy co-operatives.");
    expect(cus.nextActions.join(" ")).not.toContain("2027");
  });

  it("prints a drafted Moat plan's Stage 3 sentence once, though Stage 3 needs two pieces of proof", () => {
    const data: CheckpointData = { responses: [{ question_id: "mot.existing_check", option_id: "started", narrative: null, carry_status: null }], evidence: [ev("cp-benchmark", "mot.existing_check", "search_notes", "MOT")] };
    const s = wrap(computeEnrollment({ checkpoints: [cp("benchmark")], data: { "cp-benchmark": data }, scores: [], overrides: [] }));
    // Moat at Stage 2, and every other dimension further on, so the draft starts with Moat.
    const dims = s.checkpoints.benchmark!.dims!;
    const lowMoat = Object.fromEntries(Object.entries(dims).map(([k, d]) => [k, k === "MOT" ? d : { ...d, finalStage: 9 }])) as typeof dims;
    const actions = draftPlan(lowMoat).map((a, i) => ({
      id: `a${i}`, dimension: a.dimension, action: a.action, proof: a.proof, owner: a.owner, evidence_type: a.evidenceType, question_id: a.questionId, due_date: null,
      position: i, status: "open" as const, done_at: null, proof_url: null, proof_storage_path: null, proof_file_name: null, evidence_id: null,
    }));
    const stage3 = actions.filter((a) => a.dimension === "MOT" && a.action.startsWith("Stage 3: "));
    expect(stage3).toHaveLength(2);
    expect(stage3[0]!.action).toBe(stage3[1]!.action);

    const plan = { id: "pl", checkpoint_id: "cp-benchmark", success_statement: "", target_date: null, actions };
    const next = startupProfile(s, "benchmark", plan).dimensions.find((d) => d.code === "MOT")!.nextActions;
    expect(next.filter((a) => a === stage3[0]!.action)).toHaveLength(1);
    expect(new Set(next).size).toBe(next.length);
    // The order stays: the plan's stage sentences first, then "Produce and attach" in the places left.
    expect(next.map((a) => (a.startsWith("Produce and attach: ") ? "proof" : "plan"))).toEqual(["plan", "plan", "plan", "proof"]);
  });

  it("includes Benchmark to Endline change only when both are submitted", () => {
    const s = wrap(computeEnrollment({
      checkpoints: [cp("benchmark"), cp("midline"), cp("endline")],
      data: { "cp-benchmark": { responses: [], evidence: [] }, "cp-midline": { responses: [], evidence: [] }, "cp-endline": bench },
      scores: [], overrides: [],
    }));
    const p = startupProfile(s, "endline", null);
    expect(p.delta?.find((d) => d.name === "Product")).toEqual({ name: "Product", from: 1, to: 4, change: 3 });
  });

  it("refuses a checkpoint that has not been submitted", () => {
    const s = wrap(computeEnrollment({ checkpoints: [cp("benchmark", "in_progress")], data: {}, scores: [], overrides: [] }));
    expect(() => startupProfile(s, "benchmark", null)).toThrow(/has not submitted/);
  });
});

describe("unproven lower stages in the profile", () => {
  it("keeps the note in Why this stage and lists the missing lower-stage proof under Evidence missing", () => {
    // Product Stage 4 on a test report alone: Stages 2 and 3 have no proof of their own.
    const only4: CheckpointData = {
      responses: [{ question_id: "prd.testing_done", option_id: "measured", narrative: null, carry_status: null }],
      evidence: [ev("cp-benchmark", "prd.testing_done", "test_report", "PRD")],
    };
    const s = wrap(computeEnrollment({ checkpoints: [cp("benchmark")], data: { "cp-benchmark": only4 }, scores: [], overrides: [] }));
    const prd = startupProfile(s, "benchmark", null).dimensions.find((d) => d.code === "PRD")!;
    expect(prd).toMatchObject({ stage: 4, confidence: "Low" });
    expect(prd.rationale).toContain("Stages 2 and 3 have no proof of their own.");
    expect(prd.missing).toEqual(expect.arrayContaining(["For Stage 2: Design document / schematic", "For Stage 3: Demo, photo, video"]));
  });
});

describe("cohortSummary", () => {
  it("lists every startup, averages only submitted ones, and counts bands", () => {
    const a = wrap(computeEnrollment({ checkpoints: [cp("benchmark")], data: { "cp-benchmark": bench }, scores: [], overrides: [] }), "Alpha");
    const b = wrap(computeEnrollment({ checkpoints: [cp("benchmark", "in_progress")], data: {}, scores: [], overrides: [] }), "Beta");
    const c = cohortSummary([a, b], "benchmark", "Cohort 1", null);
    expect(c.total).toBe(2);
    expect(c.submitted).toBe(1);
    expect(c.rows[1]).toMatchObject({ startup: "Beta", average: null });
    expect(c.averages[1]).toBe(4);
    expect(c.bands).toEqual([{ band: "Explore", count: 5 }, { band: "Validate", count: 1 }, { band: "Scale", count: 0 }]);
    expect(c.showsChange).toBe(true);
  });

  it("in an Evaluation-only program, names the checkpoint Evaluation and reports no change", () => {
    const evaluation = { ...wrap(computeEnrollment({ checkpoints: [cp("benchmark")], data: { "cp-benchmark": bench }, scores: [], overrides: [] })), checkpointSetup: "evaluation" as const };
    const c = cohortSummary([evaluation], "benchmark", "Cohort 1", null);
    expect(c.checkpoint).toBe("Evaluation");
    expect(c.showsChange).toBe(false);
    expect(c.delta).toEqual([]);
    const p = startupProfile(evaluation, "benchmark", null);
    expect(p.checkpoint).toBe("Evaluation");
    expect(p.delta).toBeNull();
    // Nothing the PDFs print from these summaries names another checkpoint.
    expect(JSON.stringify([c, p])).not.toMatch(/Benchmark|Midline|Endline/);
  });
});

describe("helpers", () => {
  it("splits rationale into sentences", () => {
    expect(sentences("Stage 3 test met. Stage 5 is claimed, but its proof is missing.")).toEqual(["Stage 3 test met.", "Stage 5 is claimed, but its proof is missing."]);
  });
  it("makes report codes in the stored format", () => {
    expect(reportCode(new Date("2026-11-30T00:00:00Z"), () => 0)).toBe("VPP-2026-AAAAAA");
    expect(reportCode()).toMatch(/^VPP-\d{4}-[A-Z2-9]{6}$/);
  });
});
