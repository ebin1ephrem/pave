import { describe, expect, it } from "vitest";
import type { Checkpoint, CheckpointData, EvidenceRow } from "@/founder/api";
import { computeEnrollment } from "./compute";
import { byNeed, draftPlan, targetDate } from "./plan";

const cp: Checkpoint = { id: "cp-b", type: "benchmark", status: "submitted", submitted_at: "2026-11-01T09:00:00Z" };
const ev = (question_id: string, evidence_type: string, dimension: EvidenceRow["dimension"], review_status: EvidenceRow["review_status"] = "accepted"): EvidenceRow => ({
  id: `${question_id}-${evidence_type}-${review_status}`, checkpoint_id: "cp-b", kind: "link", url: "https://example.org", storage_path: null,
  file_name: null, evidence_type, dimension, question_id, review_status, review_note: null,
});
const dimsFor = (data: CheckpointData) => computeEnrollment({ checkpoints: [cp], data: { "cp-b": data }, scores: [], overrides: [] }).checkpoints.benchmark!.dims!;

describe("draftPlan", () => {
  // Product reaches Stage 4; every other dimension is unanswered at Stage 1.
  const dims = dimsFor({
    responses: [{ question_id: "prd.testing_done", option_id: "measured", narrative: null, carry_status: null }],
    evidence: [ev("prd.testing_done", "test_report", "PRD")],
  });

  it("weights actions to the bottleneck: 4, then 3 and 3", () => {
    const order = byNeed(dims);
    expect(order[0]).toBe("CUS");
    expect(order).not.toContain(undefined);
    expect(order[order.length - 1]).toBe("PRD");
    const plan = draftPlan(dims);
    const count = (d: string) => plan.filter((a) => a.dimension === d).length;
    expect(count(order[0]!)).toBe(4);
    expect(count(order[1]!)).toBe(3);
    expect(count(order[2]!)).toBe(3);
    expect(count("PRD")).toBe(0);
  });

  it("starts each dimension at its next stage and names the proof that shows it is done", () => {
    const first = draftPlan(dims).find((a) => a.dimension === "CUS")!;
    expect(first.action).toMatch(/^Stage 2: /);
    expect(first.proof).toBe("Conversation / interview notes");
    expect(first.evidenceType).toBe("conversation_notes");
    expect(first.questionId).toMatch(/^cus\./);
    expect(first.owner).toBe("Founders");
  });

  it("skips proof already held, but plans again for proof reviewed as weak or rejected", () => {
    const held = dimsFor({ responses: [], evidence: [ev("cus.conversations", "conversation_notes", "CUS")] });
    expect(draftPlan(held).some((a) => a.evidenceType === "conversation_notes")).toBe(false);
    const weak = dimsFor({ responses: [], evidence: [ev("cus.conversations", "conversation_notes", "CUS", "rejected")] });
    expect(draftPlan(weak).some((a) => a.evidenceType === "conversation_notes")).toBe(true);
  });

  it("sets the target 90 days after submission", () => {
    expect(targetDate("2026-11-01T09:00:00Z")).toBe("2027-01-30");
    expect(targetDate(null)).toBeNull();
  });
});
