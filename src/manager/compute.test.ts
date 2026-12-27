import { describe, expect, it } from "vitest";
import type { Checkpoint, CheckpointData, EvidenceRow, ResponseRow } from "@/founder/api";
import { FRAMEWORK_VERSION } from "@/scoring/framework";
import { bottleneckOf, computeEnrollment, findGaps, latestSubmitted, type StoredOverride, type StoredScore } from "./compute";

const cp = (type: Checkpoint["type"], status: Checkpoint["status"]): Checkpoint => ({ id: `cp-${type}`, type, status, submitted_at: null });
const answer = (question_id: string, option_id: string, extra: Partial<ResponseRow> = {}): ResponseRow => ({
  question_id, option_id, narrative: null, carry_status: null, ...extra,
});
let n = 0;
const evidence = (checkpoint_id: string, question_id: string, evidence_type: string, dimension: EvidenceRow["dimension"], review_status: EvidenceRow["review_status"] = "accepted"): EvidenceRow => ({
  id: `ev-${++n}`, checkpoint_id, kind: "link", url: "https://example.org", storage_path: null, file_name: null,
  evidence_type, dimension, question_id, review_status, review_note: null,
});

// Product Stage 4: core functions work in own tests, proven by a test report.
const benchmark: CheckpointData = {
  responses: [answer("prd.testing_done", "measured")],
  evidence: [evidence("cp-benchmark", "prd.testing_done", "test_report", "PRD")],
};

describe("computeEnrollment", () => {
  it("scores submitted checkpoints only and asks to store new system scores", () => {
    const out = computeEnrollment({
      checkpoints: [cp("benchmark", "submitted"), cp("midline", "in_progress")],
      data: { "cp-benchmark": benchmark },
      scores: [],
      overrides: [],
    });
    expect(out.checkpoints.benchmark?.dims?.PRD.finalStage).toBe(4);
    expect(out.checkpoints.midline?.dims).toBeNull();
    expect(out.toInsert).toHaveLength(6);
    expect(out.checkpoints.benchmark?.dims?.PRD.scoreId).toBeNull();
  });

  it("reuses a stored score that matches and applies the override made on it", () => {
    const first = computeEnrollment({ checkpoints: [cp("benchmark", "submitted")], data: { "cp-benchmark": benchmark }, scores: [], overrides: [] });
    const scores: StoredScore[] = first.toInsert.map((r, i) => ({
      id: `s-${i}`, checkpoint_id: r.checkpoint_id, dimension: r.dimension, system_stage: r.system_stage, confidence: r.confidence,
      rationale: r.rationale, anchor_stage: r.anchor_stage, framework_version: FRAMEWORK_VERSION, computed_at: "2026-11-20T10:00:00Z",
    }));
    const prdScore = scores.find((s) => s.dimension === "PRD")!;
    const override: StoredOverride = {
      id: "o-1", score_id: prdScore.id, checkpoint_id: "cp-benchmark", dimension: "PRD", manager_stage: 5,
      justification: "x".repeat(60), author: "m", created_at: "2026-11-21T10:00:00Z",
    };
    const out = computeEnrollment({ checkpoints: [cp("benchmark", "submitted")], data: { "cp-benchmark": benchmark }, scores, overrides: [override] });
    expect(out.toInsert).toHaveLength(0);
    const prd = out.checkpoints.benchmark!.dims!.PRD;
    expect(prd.scoreId).toBe(prdScore.id);
    expect(prd.system.stage).toBe(4);
    expect(prd.finalStage).toBe(5);
    expect(prd.override?.id).toBe("o-1");
  });

  it("drops an override whose system score has since changed, keeping it on record", () => {
    const stale: StoredScore = {
      id: "old", checkpoint_id: "cp-benchmark", dimension: "PRD", system_stage: 2, confidence: "LOW", rationale: "earlier",
      anchor_stage: null, framework_version: FRAMEWORK_VERSION, computed_at: "2026-11-20T10:00:00Z",
    };
    const override: StoredOverride = {
      id: "o-1", score_id: "old", checkpoint_id: "cp-benchmark", dimension: "PRD", manager_stage: 3,
      justification: "x".repeat(60), author: "m", created_at: "2026-11-21T10:00:00Z",
    };
    const prd = computeEnrollment({ checkpoints: [cp("benchmark", "submitted")], data: { "cp-benchmark": benchmark }, scores: [stale], overrides: [override] })
      .checkpoints.benchmark!.dims!.PRD;
    expect(prd.finalStage).toBe(4);
    expect(prd.override).toBeNull();
    expect(prd.staleOverride?.id).toBe("o-1");
  });

  it("anchors the next checkpoint on the overridden final stage and carries proof forward", () => {
    const first = computeEnrollment({ checkpoints: [cp("benchmark", "submitted")], data: { "cp-benchmark": benchmark }, scores: [], overrides: [] });
    const scores: StoredScore[] = first.toInsert.map((r, i) => ({
      id: `s-${i}`, checkpoint_id: r.checkpoint_id, dimension: r.dimension, system_stage: r.system_stage, confidence: r.confidence,
      rationale: r.rationale, anchor_stage: r.anchor_stage, framework_version: FRAMEWORK_VERSION, computed_at: "2026-11-20T10:00:00Z",
    }));
    const prdId = scores.find((s) => s.dimension === "PRD")!.id;
    const overrides: StoredOverride[] = [{
      id: "o-1", score_id: prdId, checkpoint_id: "cp-benchmark", dimension: "PRD", manager_stage: 6,
      justification: "x".repeat(60), author: "m", created_at: "2026-11-21T10:00:00Z",
    }];
    // At Midline the founder says nothing about Product: silence holds at the anchor, which is the overridden 6.
    const out = computeEnrollment({
      checkpoints: [cp("benchmark", "submitted"), cp("midline", "submitted")],
      data: { "cp-benchmark": benchmark, "cp-midline": { responses: [], evidence: [] } },
      scores,
      overrides,
    });
    const mid = out.checkpoints.midline!.dims!.PRD;
    expect(mid.system.anchorStage).toBe(6);
    expect(mid.finalStage).toBe(6);
    expect(mid.evidence.some((e) => e.carriedFrom === "benchmark")).toBe(true);
    expect(latestSubmitted(out.checkpoints)?.checkpoint.type).toBe("midline");
    expect(bottleneckOf(out.checkpoints.midline!.dims!).dimension).toBe("CUS");
  });
});

describe("findGaps", () => {
  const c = cp("benchmark", "in_progress");
  it("flags claims at Stage 4 or above with no, only weak, or only rejected proof", () => {
    const gaps = findGaps(c, {
      responses: [
        answer("prd.testing_done", "measured"), // Stage 4
        answer("cus.pattern", "pattern_logged"), // Stage 4
        answer("tea.core_team", "roles_owned"), // Stage 4
        answer("biz.who_pays", "written"), // Stage 2
        answer("cap.runway_view", "budget"), // Stage 2
      ],
      evidence: [
        evidence(c.id, "cus.pattern", "interview_log", "CUS", "weak"),
        evidence(c.id, "tea.core_team", "role_map", "TEA", "rejected"),
        evidence(c.id, "biz.who_pays", "written_model", "BIZ", "rejected"),
        evidence(c.id, "cap.runway_view", "budget_runway_sheet", "CAP", "pending"),
      ],
    }, []);
    expect(gaps.map((g) => [g.questionId, g.issue])).toEqual([
      ["prd.testing_done", "missing"],
      ["cus.pattern", "weak"],
      ["tea.core_team", "rejected"],
    ]);
  });

  it("does not list Stage 2 or Stage 3 answers without an attachment: they are answered in writing", () => {
    const gaps = findGaps(c, {
      responses: [
        answer("cus.conversations", "a_few"), // Stage 2
        answer("prd.testing_done", "informal"), // Stage 3
        answer("tea.core_team", "in_talks"), // Stage 2
        answer("cus.segment_clarity", "one_group_named"), // Stage 3
      ],
      evidence: [],
    }, []);
    expect(gaps).toEqual([]);
  });

  it("still lists a Stage 2 or 3 answer whose only proof was reviewed as weak, since it scores one lower", () => {
    const gaps = findGaps(c, { responses: [answer("prd.testing_done", "informal")], evidence: [evidence(c.id, "prd.testing_done", "test_report", "PRD", "weak")] }, []);
    expect(gaps.map((g) => [g.questionId, g.issue, g.claimedStage])).toEqual([["prd.testing_done", "weak", 3]]);
  });

  it("lists a Stage 4 answer without an attachment, and nothing once proof is attached", () => {
    const responses = [answer("cus.segment_clarity", "confirmed_by_interviews")]; // Stage 4
    expect(findGaps(c, { responses, evidence: [] }, []).map((g) => [g.questionId, g.issue, g.claimedStage])).toEqual([["cus.segment_clarity", "missing", 4]]);
    expect(findGaps(c, { responses, evidence: [evidence(c.id, "cus.segment_clarity", "interview_log", "CUS")] }, [])).toEqual([]);
    // The same with Stage 2 and 3 answers attached: nothing listed either.
    expect(findGaps(c, {
      responses: [answer("cus.conversations", "a_few"), answer("prd.testing_done", "informal")],
      evidence: [evidence(c.id, "cus.conversations", "conversation_notes", "CUS"), evidence(c.id, "prd.testing_done", "test_report", "PRD")],
    }, [])).toEqual([]);
  });

  it("counts proof carried from an earlier checkpoint unless the answer was marked lost", () => {
    const prior = evidence("cp-benchmark", "prd.testing_done", "test_report", "PRD");
    const carried = [{ row: prior, from: "benchmark" as const }];
    expect(findGaps(c, { responses: [answer("prd.testing_done", "measured")], evidence: [] }, carried)).toHaveLength(0);
    expect(findGaps(c, { responses: [answer("prd.testing_done", "measured", { carry_status: "lost" })], evidence: [] }, carried)).toHaveLength(1);
  });
});

describe("unproven lower stages on the gaps list", () => {
  it("8. adds one unproven_below gap for a dimension whose awarded stage has unproven stages below it", () => {
    // Customer Stage 5 proven (user test and change record); Stages 2 to 4 have no proof of their own.
    const data: CheckpointData = {
      responses: [answer("cus.user_testing", "feedback_changed_something")],
      evidence: [
        evidence("cp-benchmark", "cus.user_testing", "user_test_record", "CUS"),
        evidence("cp-benchmark", "cus.user_testing", "change_record", "CUS"),
      ],
    };
    const out = computeEnrollment({ checkpoints: [cp("benchmark", "submitted")], data: { "cp-benchmark": data }, scores: [], overrides: [] });
    const result = out.checkpoints.benchmark!;
    expect(result.dims!.CUS.system.stage).toBe(5);
    const gaps = result.gaps.filter((g) => g.issue === "unproven_below");
    expect(gaps.filter((g) => g.dimension === "CUS")).toHaveLength(1);
    const gap = gaps.find((g) => g.dimension === "CUS")!;
    expect(gap.claimedStage).toBe(5);
    expect(gap.unprovenStages).toEqual([2, 3, 4]);
    expect(gap.questionText).toBe("Stages 2, 3 and 4 have no proof of their own.");
    expect(gap.evidenceTypes).toEqual(["conversation_notes", "segment_problem_statement", "interview_log", "written_offer"]);
    // The answer itself is proven, so it is not also listed as a missing-proof gap.
    expect(result.gaps.filter((g) => g.dimension === "CUS" && g.issue !== "unproven_below")).toEqual([]);
  });

  it("leaves out Stages 2 and 3 when a real written answer covers them; Stage 4 still needs proof", () => {
    const data: CheckpointData = {
      responses: [
        answer("cus.user_testing", "feedback_changed_something"),
        answer("cus.segment_clarity", "one_group_named", { narrative: "Smallholder dairy farmers with under ten cattle." }),
      ],
      evidence: [
        evidence("cp-benchmark", "cus.user_testing", "user_test_record", "CUS"),
        evidence("cp-benchmark", "cus.user_testing", "change_record", "CUS"),
      ],
    };
    const out = computeEnrollment({ checkpoints: [cp("benchmark", "submitted")], data: { "cp-benchmark": data }, scores: [], overrides: [] });
    const gap = out.checkpoints.benchmark!.gaps.find((g) => g.issue === "unproven_below" && g.dimension === "CUS")!;
    expect(gap.unprovenStages).toEqual([4]);
    expect(gap.unbrokenStage).toBe(3);
    expect(gap.questionText).toBe("Stage 4 has no proof of its own.");
    expect(gap.evidenceTypes).toEqual(["interview_log", "written_offer"]);
  });

  it("lists no unproven_below gap for checkpoints that are not submitted", () => {
    const out = computeEnrollment({
      checkpoints: [cp("benchmark", "in_progress")],
      data: { "cp-benchmark": { responses: [answer("cus.user_testing", "feedback_changed_something")], evidence: [] } },
      scores: [],
      overrides: [],
    });
    expect(out.checkpoints.benchmark!.gaps.some((g) => g.issue === "unproven_below")).toBe(false);
  });
});

describe("rows sent to record_scores pass the database score checks (migration 20261219120000)", () => {
  it("only for submitted checkpoints, with a non-empty rationale, a well-formed version and array evidence lists", () => {
    const out = computeEnrollment({
      checkpoints: [cp("benchmark", "submitted"), cp("midline", "in_progress"), cp("endline", "not_started")],
      data: {
        "cp-benchmark": benchmark,
        "cp-midline": { responses: [answer("cus.user_testing", "feedback_changed_something")], evidence: [] },
      },
      scores: [],
      overrides: [],
    });
    expect(out.toInsert).toHaveLength(6);
    for (const row of out.toInsert) {
      expect(row.checkpoint_id).toBe("cp-benchmark"); // record_scores refuses any other (G4)
      expect(row.rationale.trim().length).toBeGreaterThan(0); // G1
      expect(row.framework_version).toMatch(/^[0-9]+(\.[0-9]+)*$/); // G2
      expect(Array.isArray(row.evidence_used)).toBe(true); // G3
      expect(Array.isArray(row.evidence_missing)).toBe(true);
    }
  });
});
