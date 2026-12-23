import { describe, expect, it } from "vitest";
import { DIMENSIONS } from "../../framework/schema";
import { QUESTIONS } from "@/scoring/framework";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { scoreCheckpoint, type Submission } from "@/scoring/engine";
import { VPAF } from "@/scoring/framework";
import { computeProgress, isAnswered, type ProgressInput } from "./progress";

const bank = QUESTIONS.questions;
const empty: ProgressInput = { responses: {}, evidence: [], previousEvidence: null };
/** A low option (no stage, or Stage 1: never needs proof) or the first at Stage 4 or above (proof required), for a question. */
const at = (q: (typeof bank)[number], high: boolean) => q.options.find((o) => (high ? (o.stage ?? 0) >= 4 : (o.stage ?? 0) <= 1))!.id;
/** The option at exactly this stage. */
const atStage = (q: (typeof bank)[number], stage: number) => q.options.find((o) => o.stage === stage)!.id;
const [cus1, cus2, cus3] = bank.filter((q) => q.dimension === "CUS");

describe("computeProgress", () => {
  it("counts 50 questions: Customer 10, the other five 8 each, none answered yet", () => {
    const p = computeProgress(empty);
    expect(p.total).toBe(50);
    expect(p.answered).toBe(0);
    expect(p.needProof).toBe(0);
    expect(p.dimensions.map((d) => [d.code, d.total])).toEqual([["CUS", 10], ["PRD", 8], ["BIZ", 8], ["MOT", 8], ["TEA", 8], ["CAP", 8]]);
    expect(p.dimensions.map((d) => d.name)).toEqual(DIMENSIONS.map((d) => d.name));
    expect(p.dimensions.map((d) => d.step)).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it("answered means an option is chosen, or Lost with its explanation: a note alone or a carry choice alone does not count", () => {
    const p = computeProgress({
      ...empty,
      responses: {
        [cus1!.id]: { option_id: at(cus1!, false) },
        [cus2!.id]: { option_id: null },
        [cus3!.id]: { option_id: null, carry_status: "changed" },
      },
    });
    expect(p.answered).toBe(1);
    expect(p.dimensions[0]).toMatchObject({ answered: 1, total: 10 });
  });

  it("Stage 2 and Stage 3 answers without an attachment do not need proof; Stage 4 does", () => {
    // cus.segment_clarity has options at Stages 1 to 4.
    const one = (stage: number) => ({ [cus1!.id]: { option_id: atStage(cus1!, stage) } });
    expect(computeProgress({ ...empty, responses: one(1) }).needProof).toBe(0);
    expect(computeProgress({ ...empty, responses: one(2) }).needProof).toBe(0);
    expect(computeProgress({ ...empty, responses: one(3) }).needProof).toBe(0);
    expect(computeProgress({ ...empty, responses: one(4) }).needProof).toBe(1);
    expect(computeProgress({ ...empty, responses: one(4) }).dimensions[0]!.needProof).toBe(1);
    expect(computeProgress({ ...empty, responses: one(4), evidence: [{ question_id: cus1!.id }] }).needProof).toBe(0);
  });

  it("an answer at Stage 4 or above needs proof unless evidence is attached now", () => {
    const responses = { [cus1!.id]: { option_id: at(cus1!, true) }, [cus2!.id]: { option_id: at(cus2!, false) } };
    expect(computeProgress({ ...empty, responses }).needProof).toBe(1); // Stage 1 or below never needs proof
    expect(computeProgress({ ...empty, responses, evidence: [{ question_id: cus1!.id }] }).needProof).toBe(0);
    expect(computeProgress({ ...empty, responses, evidence: [{ question_id: cus2!.id }, { question_id: null }] }).needProof).toBe(1);
  });

  it("proof carried from the previous checkpoint counts, unless the answer was marked Lost", () => {
    const previousEvidence = [{ question_id: cus1!.id }];
    const still = { [cus1!.id]: { option_id: at(cus1!, true), carry_status: "still_true" as const } };
    expect(computeProgress({ ...empty, responses: still, previousEvidence }).needProof).toBe(0);
    const lost = { [cus1!.id]: { option_id: at(cus1!, true), carry_status: "lost" as const } };
    expect(computeProgress({ ...empty, responses: lost, previousEvidence }).needProof).toBe(1);
    expect(computeProgress({ ...empty, responses: lost, previousEvidence, evidence: [{ question_id: cus1!.id }] }).needProof).toBe(0);
    const p = computeProgress({ ...empty, responses: lost, previousEvidence });
    expect(p.dimensions[0]!.needProof).toBe(1);
  });

  it("lists every unanswered question in form order, with its step and its number on the form", () => {
    const answeredAll = Object.fromEntries(bank.map((q) => [q.id, { option_id: q.options[0]!.id }]));
    const prd = bank.filter((q) => q.dimension === "PRD");
    const cap = bank.filter((q) => q.dimension === "CAP");
    delete answeredAll[cus2!.id];
    delete answeredAll[prd[7]!.id];
    delete answeredAll[cap[0]!.id];
    const p = computeProgress({ ...empty, responses: answeredAll });
    expect(p.answered).toBe(47);
    expect(p.unanswered).toEqual([
      { id: cus2!.id, dimension: "CUS", dimensionName: "Customer", step: 0, number: 2 },
      { id: prd[7]!.id, dimension: "PRD", dimensionName: "Product", step: 1, number: 8 },
      { id: cap[0]!.id, dimension: "CAP", dimensionName: "Capital", step: 5, number: 1 },
    ]);
    expect(computeProgress(empty).unanswered).toHaveLength(50);
    expect(computeProgress(empty).unanswered[0]).toMatchObject({ dimension: "CUS", number: 1 });
  });
});

describe("Lost answers in the progress count", () => {
  // Marking an earlier answer "Lost" clears the option (form.tsx); the explanation is the narrative.
  const lost = (narrative: string | null) => ({ option_id: null, carry_status: "lost" as const, narrative });

  it("counts Lost with its explanation written as answered", () => {
    expect(isAnswered(lost("The pilot customer cancelled in October."))).toBe(true);
    const p = computeProgress({ ...empty, responses: { [cus1!.id]: lost("The pilot customer cancelled in October.") } });
    expect(p.answered).toBe(1);
    expect(p.dimensions[0]).toMatchObject({ answered: 1, total: 10, needProof: 0 });
    expect(p.unanswered.map((u) => u.id)).not.toContain(cus1!.id);
  });

  it("still counts Lost without an explanation, or with only spaces, as unanswered", () => {
    for (const r of [lost(null), lost(""), lost("   \n ")]) {
      expect(isAnswered(r)).toBe(false);
      const p = computeProgress({ ...empty, responses: { [cus1!.id]: r } });
      expect(p.answered).toBe(0);
      expect(p.unanswered[0]).toMatchObject({ id: cus1!.id, dimension: "CUS", number: 1 });
    }
  });

  it("does not count Still true or Changed with a note but no option", () => {
    expect(isAnswered({ option_id: null, carry_status: "still_true", narrative: "Same as before." })).toBe(false);
    expect(isAnswered({ option_id: null, carry_status: "changed", narrative: "Different now." })).toBe(false);
  });
});

describe("scoring is unchanged by the Lost counting rule", () => {
  it("the scoring engine does not use the progress count", () => {
    const engine = readFileSync(join(__dirname, "..", "scoring", "engine.ts"), "utf8");
    expect(engine).not.toMatch(/founder\/progress|isAnswered|computeProgress/);
  });

  it("scores a Midline with Lost answers, explained and not, exactly as before: the loss alone does not lower the stage", () => {
    const prd = bank.find((q) => q.id === "prd.what_exists")!;
    const submission = (narrative: string | null): Submission => ({
      answers: [{ questionId: prd.id, optionId: null, carry: "lost", narrative }],
      evidence: [],
      anchors: { PRD: { stage: 3, evidence: [{ id: "a1", dimension: "PRD", evidenceType: "demo_media", review: "accepted", questionId: prd.id, carried: true }] } },
    });
    const explained = scoreCheckpoint(VPAF, QUESTIONS, submission("The prototype was destroyed in a flood."));
    const unexplained = scoreCheckpoint(VPAF, QUESTIONS, submission(null));
    const stages = (s: typeof explained) => s.map((d) => [d.dimension, d.stage]);
    // Before this change: the earlier stage holds, the lost proof is dropped, nothing else moves.
    expect(stages(explained)).toEqual(stages(unexplained));
    const prdScore = explained.find((d) => d.dimension === "PRD")!;
    expect(prdScore.stage).toBe(3);
    expect(prdScore.evidenceUsed).toHaveLength(0);
    // Counting it as answered gives the engine nothing new: the full results are identical.
    expect(JSON.stringify(explained.filter((d) => d.dimension !== "PRD"))).toBe(JSON.stringify(unexplained.filter((d) => d.dimension !== "PRD")));
  });
});
