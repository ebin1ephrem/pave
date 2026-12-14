import { describe, expect, it } from "vitest";
import type { Checkpoint, EvidenceRow } from "@/founder/api";
import { computeEnrollment, type Gap } from "./compute";
import { gapRequestNote } from "./gap-note";

const cp: Checkpoint = { id: "cp-benchmark", type: "benchmark", status: "submitted", submitted_at: null };
const ev = (evidence_type: string): EvidenceRow => ({
  id: evidence_type, checkpoint_id: cp.id, kind: "link", url: "https://example.org", storage_path: null, file_name: null,
  evidence_type, dimension: "CUS", question_id: "cus.user_testing", review_status: "accepted", review_note: null,
});

describe("gapRequestNote", () => {
  it("asks for proof of the unproven lower stages, by number only", () => {
    // Customer Stage 5 proven; Stages 2 to 4 have no proof of their own.
    const out = computeEnrollment({
      checkpoints: [cp],
      data: { [cp.id]: { responses: [{ question_id: "cus.user_testing", option_id: "feedback_changed_something", narrative: null, carry_status: null }], evidence: [ev("user_test_record"), ev("change_record")] } },
      scores: [],
      overrides: [],
    });
    const gap = out.checkpoints.benchmark!.gaps.find((g) => g.issue === "unproven_below")!;
    expect(gap.unbrokenStage).toBe(1);
    const note = gapRequestNote(gap, "Customer", ["Conversation notes", "Interview log"]);
    expect(note).toBe(
      "Customer is at Stage 5, but stages 2, 3 and 4 have no proof of their own. Please attach proof for Stages 2, 3 and 4, for example: Conversation notes, Interview log.",
    );
    expect(note).not.toMatch(/\blevels?\b/i);
  });

  it("names a single unproven stage in the singular", () => {
    const gap = { issue: "unproven_below", unprovenStages: [3], claimedStage: 5, questionText: "Stage 3 has no proof of its own." } as Gap;
    expect(gapRequestNote(gap, "Product", ["Demo"])).toBe("Product is at Stage 5, but stage 3 has no proof of its own. Please attach proof for Stage 3, for example: Demo.");
  });

  it("keeps the wording for an answer whose own proof is missing", () => {
    const gap = { issue: "missing", questionText: "What have you tested?", answer: "Measured" } as Gap;
    expect(gapRequestNote(gap, "Product", ["Test report"])).toBe("For “What have you tested?” you answered “Measured”. Please attach one of: Test report.");
  });
});
