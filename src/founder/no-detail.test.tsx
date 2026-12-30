import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SubmitConfirm } from "@/founder/submit-confirm";
import { scoreCheckpoint } from "@/scoring/engine";
import { QUESTIONS, VPAF } from "@/scoring/framework";
import { computeProgress, detailLabelNote, NO_DETAIL_HINT, noDetailLine, type ProgressInput } from "./progress";

const empty: ProgressInput = { responses: {}, evidence: [], previousEvidence: null };
const SEG = "cus.segment_clarity"; // own_belief 1, mixed_answers 2, one_group_named 3, confirmed_by_interviews 4
const with1 = (option: string, narrative?: string | null) => ({ ...empty, responses: { [SEG]: { option_id: option, narrative } } });
const flagged = (input: ProgressInput) => computeProgress(input).noDetailIds;
/** The stage the engine gives Customer for the same answers. */
const customerStage = (input: ProgressInput) =>
  scoreCheckpoint(VPAF, QUESTIONS, {
    answers: Object.entries(input.responses).map(([questionId, r]) => ({ questionId, optionId: r?.option_id ?? null, narrative: r?.narrative ?? null })),
    evidence: [],
  }).find((d) => d.dimension === "CUS")!.stage;

describe("the 'will not count' hint for Stage 2 and 3 answers", () => {
  it("shows for a Stage 2 answer with a blank, 'na' or 'tbd' note and no attachment", () => {
    for (const note of [undefined, null, "", "   ", "na", "tbd", "N/A", "[your answer here]"]) {
      expect(flagged(with1("mixed_answers", note)), String(note)).toEqual([SEG]);
    }
    expect(flagged(with1("one_group_named", "na"))).toEqual([SEG]); // Stage 3 too
  });

  it("goes away with a real note or an attachment (this checkpoint's or carried)", () => {
    expect(flagged(with1("mixed_answers", "Smallholder dairy farmers in two districts."))).toEqual([]);
    expect(flagged({ ...with1("mixed_answers", "na"), evidence: [{ question_id: SEG }] })).toEqual([]);
    expect(flagged({ ...with1("mixed_answers", ""), previousEvidence: [{ question_id: SEG }] })).toEqual([]);
  });

  it("never shows for Stage 1 or for Stage 4 and above", () => {
    expect(flagged(with1("own_belief", ""))).toEqual([]);
    expect(flagged(with1("confirmed_by_interviews", ""))).toEqual([]);
    expect(flagged({ ...empty, responses: { "cus.user_testing": { option_id: "feedback_changed_something", narrative: "" } } })).toEqual([]);
  });

  it("uses the engine's cover rule: a real note on a higher answer in the same dimension covers it, a lower one or another dimension does not", () => {
    // A real note on a Stage 3 Customer answer covers a blank Stage 2 one.
    expect(flagged({ ...empty, responses: { [SEG]: { option_id: "mixed_answers", narrative: "" }, "cus.written_offer": { option_id: "verbal_only", narrative: "Told three shops our price." } } })).toEqual([]);
    // A note on a Team answer does not cover a Customer one.
    expect(flagged({ ...empty, responses: { [SEG]: { option_id: "mixed_answers", narrative: "" }, "tea.core_team": { option_id: "in_talks", narrative: "Talking to a co-founder." } } })).toEqual([SEG]);
  });

  it("agrees with the score: flagged answers score Stage 1, and the note lifts them", () => {
    expect(customerStage(with1("mixed_answers", "tbd"))).toBe(1);
    expect(customerStage(with1("mixed_answers", "Smallholder dairy farmers in two districts."))).toBe(2);
  });

  it("counts per dimension and overall, with the line for Before you submit and the confirmation", () => {
    const p = computeProgress({ ...empty, responses: { [SEG]: { option_id: "mixed_answers" }, "tea.core_team": { option_id: "in_talks", narrative: "na" } } });
    expect(p.noDetail).toBe(2);
    expect(p.dimensions.filter((d) => d.noDetail).map((d) => [d.code, d.noDetail])).toEqual([["CUS", 1], ["TEA", 1]]);
    expect(noDetailLine(0)).toBe("");
    expect(noDetailLine(1)).toBe("1 answer has no written detail and may not count.");
    expect(noDetailLine(2)).toBe("2 answers have no written detail and may not count.");
  });

  it("labels Add detail as needed for Stage 2 and 3 answers, optional otherwise", () => {
    expect(detailLabelNote(2)).toBe("(needed for this answer to count, unless proof is attached)");
    expect(detailLabelNote(3)).toBe("(needed for this answer to count, unless proof is attached)");
    for (const s of [null, undefined, 1, 4, 9]) expect(detailLabelNote(s)).toBe("(optional)");
  });
});

describe("the confirmation and the form", () => {
  const noop = () => undefined;

  it("adds the line to the submit confirmation only when there are such answers, and Yes, submit stays enabled", () => {
    const none = renderToStaticMarkup(<SubmitConfirm onCancel={noop} onConfirm={noop} />);
    expect(none).not.toContain("written detail");
    const two = renderToStaticMarkup(<SubmitConfirm onCancel={noop} onConfirm={noop} noDetail={2} />);
    expect(two).toContain("2 answers have no written detail and may not count.");
    expect(two).toMatch(/aria-describedby="[^"]+-no-detail"/);
    expect(/<button[^>]*>Yes, submit<\/button>/.exec(two)![0]).not.toMatch(/\sdisabled=""/);
  });

  it("shows the hint with an icon and text, hides it once locked, and never blocks submitting", () => {
    const form = readFileSync("src/pages/founder/form.tsx", "utf8");
    expect(form).toContain("noDetail={!locked && progress.noDetailIds.includes(q.id)}");
    expect(form).toContain("{NO_DETAIL_HINT}");
    expect(form).toContain('<TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />');
    expect(form).toContain("Will not count yet: ");
    expect(form).toContain("noDetail={progress.noDetail}");
    // The Submit button and the save block do not look at the hint.
    const submit = /<Button\s+ref=\{submitButton\}[\s\S]*?onClick=\{onSubmitPressed\}/.exec(form)![0];
    expect(submit).toContain("disabled={asManager && nothingAnswered}");
    expect(submit).not.toMatch(/noDetail/);
    expect(readFileSync("src/founder/submit-gate.ts", "utf8")).not.toMatch(/noDetail/);
    expect(readFileSync("src/founder/autosave.ts", "utf8")).not.toMatch(/noDetail/);
    expect(NO_DETAIL_HINT).toBe("Add a sentence about this in Add detail, or this answer will not count.");
  });

  it("is the same for a manager filling in on the founder's behalf: the hint does not depend on who is filling in", () => {
    const form = readFileSync("src/pages/founder/form.tsx", "utf8");
    const line = form.split("\n").find((l) => l.includes("noDetail={!locked"))!;
    expect(line).not.toMatch(/asManager|adminView/);
  });
});
