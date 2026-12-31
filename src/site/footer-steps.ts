/**
 * The steps of the footer "Ask a question" form (components/footer-question.tsx), kept free of
 * React so they can be tested. The fields, their validation and what is sent are unchanged
 * (validateFooterQuestion and submitFooterQuestion in demo-request.ts); the steps only decide
 * which fields are shown and checked together.
 */
import { type FooterQuestion, type FooterQuestionErrors, validateFooterQuestion } from "@/site/demo-request";

export interface FooterStep {
  title: string;
  /** In the order they are shown, so the first error is the first field on screen. */
  fields: (keyof FooterQuestion)[];
}

export const FOOTER_STEPS: FooterStep[] = [
  { title: "Your question", fields: ["message"] },
  { title: "Who you are", fields: ["workEmail", "fullName"] },
  { title: "Consent and send", fields: ["consent"] },
];

export const LAST_STEP = FOOTER_STEPS.length - 1;

/** "Step 2 of 3" for a 0-based step. */
export const stepLabel = (step: number) => `Step ${step + 1} of ${FOOTER_STEPS.length}`;

/** What screen readers hear when the step changes: "Step 2 of 3: Who you are". */
export const stepAnnouncement = (step: number) => `${stepLabel(step)}: ${FOOTER_STEPS[step]!.title}`;

/** The progress bar's width, in percent: a third, two thirds, all of it. */
export const stepProgress = (step: number) => Math.round(((step + 1) / FOOTER_STEPS.length) * 100);

/** This step's errors only, in the order its fields are shown. */
export function stepErrors(form: FooterQuestion, step: number): FooterQuestionErrors {
  const all = validateFooterQuestion(form);
  const out: FooterQuestionErrors = {};
  for (const f of FOOTER_STEPS[step]!.fields) if (all[f]) out[f] = all[f];
  return out;
}

/** The step a field is on. */
export const stepOf = (field: keyof FooterQuestion) => FOOTER_STEPS.findIndex((s) => s.fields.includes(field));

/** The first field with an error, in form order across all steps, or null. */
export function firstErrorField(errors: FooterQuestionErrors): keyof FooterQuestion | null {
  for (const s of FOOTER_STEPS) for (const f of s.fields) if (errors[f]) return f;
  return null;
}

export type StepMove =
  /** Stay on this step and focus the first field with an error. */
  | { type: "stay"; focus: keyof FooterQuestion }
  /** Go to the next step and focus its heading. */
  | { type: "advance"; step: number }
  /** Last step, all checked: send. */
  | { type: "submit" };

/** Next (or Enter): checks only this step's fields. Never skips a step. */
export function moveForward(form: FooterQuestion, step: number): StepMove {
  const errors = stepErrors(form, step);
  const first = firstErrorField(errors);
  if (first) return { type: "stay", focus: first };
  if (step < LAST_STEP) return { type: "advance", step: step + 1 };
  // Last step: check everything once more, in case an earlier field was emptied after Back.
  const all = firstErrorField(validateFooterQuestion(form));
  return all ? { type: "stay", focus: all } : { type: "submit" };
}

/** Back: one step, never before the first. */
export const moveBack = (step: number) => Math.max(0, step - 1);
