// Progress through the assessment form: how many questions are answered and how many answers still
// need proof, per dimension and overall, and which questions are unanswered. Pure, so it can be tested.
// "Answered" means an option is chosen, or (at Midline and Endline) the earlier answer is marked
// "Lost" and the loss is explained. Counting only: scoring is unchanged (src/scoring/engine.ts).

import { needsProof } from "@/lib/proof-rule";
import { DIMENSIONS } from "../../framework/schema";
import type { CarryStatus } from "@/scoring/engine";
import { QUESTIONS } from "@/scoring/framework";

type Bank = typeof QUESTIONS.questions;

export interface ProgressInput {
  /** This checkpoint's answers, by question id. */
  responses: Record<string, AnswerLike | undefined>;
  /** Evidence attached at this checkpoint. */
  evidence: readonly { question_id: string | null }[];
  /** Evidence from the previous submitted checkpoint, or null when there is none. It still counts
   *  as proof unless the founder marked the answer "Lost". */
  previousEvidence: readonly { question_id: string | null }[] | null;
}

export interface DimensionProgress {
  code: string;
  name: string;
  /** Position of the dimension in the form (0 = first step). */
  step: number;
  total: number;
  answered: number;
  /** Answered at Stage 4 or above with no proof, at this checkpoint or carried from the last (Stages 2 and 3 are answered in writing). */
  needProof: number;
}

export interface UnansweredQuestion {
  id: string;
  dimension: string;
  dimensionName: string;
  step: number;
  /** The question's number within its step, as shown on the form (1, 2, ...). */
  number: number;
}

export interface Progress {
  dimensions: DimensionProgress[];
  answered: number;
  total: number;
  needProof: number;
  /** Every unanswered question, in form order. */
  unanswered: UnansweredQuestion[];
}

/** The parts of a response that decide whether it counts as answered. */
export interface AnswerLike {
  option_id: string | null;
  carry_status?: CarryStatus | null;
  narrative?: string | null;
}

/**
 * Whether a question counts as answered in the progress count: an option is chosen, or the earlier
 * answer is marked "Lost" with the explanation written. "Lost" with no explanation is not answered.
 */
export const isAnswered = (r: AnswerLike | undefined) =>
  !!r?.option_id || (r?.carry_status === "lost" && !!r.narrative?.trim());

export function computeProgress(
  input: ProgressInput,
  bank: Bank = QUESTIONS.questions,
  dimensions: readonly { code: string; name: string }[] = DIMENSIONS,
): Progress {
  const { responses, evidence, previousEvidence } = input;
  const hasProof = (questionId: string) =>
    evidence.some((e) => e.question_id === questionId) ||
    (responses[questionId]?.carry_status !== "lost" && !!previousEvidence?.some((e) => e.question_id === questionId));

  const unanswered: UnansweredQuestion[] = [];
  const perDimension = dimensions.map((d, step) => {
    const qs = bank.filter((q) => q.dimension === d.code);
    let answered = 0;
    let needProof = 0;
    qs.forEach((q, i) => {
      const r = responses[q.id];
      if (!isAnswered(r)) {
        unanswered.push({ id: q.id, dimension: d.code, dimensionName: d.name, step, number: i + 1 });
        return;
      }
      answered++;
      const stage = q.options.find((o) => o.id === r!.option_id)?.stage ?? null;
      if (needsProof(stage) && !hasProof(q.id)) needProof++;
    });
    return { code: d.code, name: d.name, step, total: qs.length, answered, needProof };
  });

  return {
    dimensions: perDimension,
    answered: perDimension.reduce((n, d) => n + d.answered, 0),
    total: perDimension.reduce((n, d) => n + d.total, 0),
    needProof: perDimension.reduce((n, d) => n + d.needProof, 0),
    unanswered,
  };
}
