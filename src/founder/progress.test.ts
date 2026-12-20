import { describe, expect, it } from "vitest";
import { DIMENSIONS } from "../../framework/schema";
import { QUESTIONS } from "@/scoring/framework";
import { computeProgress, type ProgressInput } from "./progress";

const bank = QUESTIONS.questions;
const empty: ProgressInput = { responses: {}, evidence: [], previousEvidence: null };
/** A low option (no stage, or Stage 1: never needs proof) or the first above Stage 1, for a question. */
const at = (q: (typeof bank)[number], high: boolean) => q.options.find((o) => ((o.stage ?? 0) > 1) === high)!.id;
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

  it("answered means an option is chosen: a note alone or a carry choice alone does not count", () => {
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

  it("an answer above Stage 1 needs proof unless evidence is attached now", () => {
    const responses = { [cus1!.id]: { option_id: at(cus1!, true) }, [cus2!.id]: { option_id: at(cus2!, false) } };
    expect(computeProgress({ ...empty, responses }).needProof).toBe(1); // no stage or Stage 1 never needs proof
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
