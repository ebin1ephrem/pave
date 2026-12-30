import { SUBMIT_GATE } from "@/content/app-copy";
import type { Progress, UnansweredQuestion } from "@/founder/progress";

/**
 * Whether the checkpoint may be submitted yet. This is where the two ways into the form part: a
 * founder must answer every question; a manager filling in on the founder's behalf (`asManager`) may
 * submit a partial set, as before. Only answers count: detail and evidence stay optional.
 */
export interface SubmitGate {
  /** Questions the founder still has to answer. Always 0 for a manager. */
  left: number;
  /** The first of them, in form order. */
  first: UnansweredQuestion | null;
}

export function submitGate({ asManager, progress }: { asManager: boolean; progress: Pick<Progress, "unanswered"> }): SubmitGate {
  if (asManager) return { left: 0, first: null };
  return { left: progress.unanswered.length, first: progress.unanswered[0] ?? null };
}

/** "1 question left", "12 questions left". */
export const questionsLeft = (n: number): string => (n === 1 ? SUBMIT_GATE.oneLeft : `${n} ${SUBMIT_GATE.manyLeft}`);
