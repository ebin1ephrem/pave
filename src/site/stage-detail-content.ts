import type { DimensionCode } from "../../framework/schema";

/**
 * Full stage detail for the public site: stage statements, typical evidence and scoring rules.
 * Held back until the framework text has had an independent IP review. Pages use this module only
 * behind SHOW_STAGE_DETAIL (src/site/config.ts); while that is false the bundler drops it, and
 * scripts/check-bundle.sh fails the build check if any of this text reaches dist/.
 * Keep this file free of side effects so it can be dropped.
 */

/** Framework page: Stage 1, 5 and 9 for each dimension. */
export const STAGE_EXAMPLES: Record<DimensionCode, { stage: 1 | 5 | 9; text: string }[]> = {
  CUS: [
    { stage: 1, text: "The customer and problem are the founders' own belief." },
    { stage: 5, text: "Target users have tried the concept or prototype, and their feedback changed something." },
    { stage: 9, text: "Customers arrive without founders selling each deal, stay, and buy more." },
  ],
  PRD: [
    { stage: 1, text: "Described, nothing built." },
    { stage: 5, text: "Changed because of test results, and failing less often." },
    { stage: 9, text: "Running at commercial volume with support in place." },
  ],
  BIZ: [
    { stage: 1, text: "The team cannot say who pays or why." },
    { stage: 5, text: "Unit cost and margin come from real figures, and routes to market are chosen." },
    { stage: 9, text: "The model sustains growth and its figures are reviewed on a schedule." },
  ],
  MOT: [
    { stage: 1, text: "Unclear what is hard to copy or who owns it." },
    { stage: 5, text: "Protection is being prepared with professional help." },
    { stage: 9, text: "The position is maintained, monitored, and earns business value." },
  ],
  TEA: [
    { stage: 1, text: "One founder with key skills missing." },
    { stage: 5, text: "Independent advisers are active and a hiring plan covers the most pressing gap." },
    { stage: 9, text: "A leadership team runs the company and governance holds as it grows." },
  ],
  CAP: [
    { stage: 1, text: "No view of what is needed or how long cash lasts." },
    { stage: 5, text: "Conversations with funders are live and each milestone has an amount." },
    { stage: 9, text: "Several sources to choose from, with reliable forecasting." },
  ],
};

/** Framework page: the "Typical evidence" line on each dimension card. */
export const TYPICAL_EVIDENCE: Record<DimensionCode, string> = {
  CUS: "Interview notes, signed letters of intent, invoices, pipeline.",
  PRD: "Demos, test reports, trial logs.",
  BIZ: "Price discussions with buyers, cost sheets, sales records.",
  MOT: "Ownership agreements, filing receipts, protection plan.",
  TEA: "Role map, weekly tracker, adviser activity.",
  CAP: "Runway sheet, pitch deck, funder correspondence, commitment letters.",
};

/** Framework page: "How a stage is awarded." */
export const SCORING_RULES = [
  "The highest stage with proof.",
  "One stage lower if the proof is weak.",
  "The lower stage where two are arguable.",
  "No proof, no credit.",
  "Contradictions are not counted.",
  "Missing uploads lower confidence; they do not cancel a written answer.",
] as const;

/** Framework and home pages: how change is measured across checkpoints. */
export const CHECKPOINT_RULES = [
  { name: "Anchor", text: "Each review starts from the last stage and the evidence behind it." },
  { name: "Ratchet", text: "A stage drops only when there is proof of loss, a pivot, or an earlier over-score." },
  { name: "Silence", text: "A dimension nobody mentioned stays where it was." },
] as const;

/** Home page: the short scoring line under "PAVE places each venture on a stage." */
export const HOME_SCORING_LINE =
  "The highest stage with proof is awarded. Weak proof scores one stage lower. Claims with no proof are not counted.";

/** Product page: the scoring rules at the start of "Scores you can explain to a funder." */
export const PRODUCT_SCORING_RULES = [
  "The highest stage with proof is awarded.",
  "Weak proof scores one stage lower.",
  "Where two stages are arguable, the lower one is taken.",
  "Contradictory answers are not counted.",
] as const;
