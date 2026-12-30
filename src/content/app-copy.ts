/**
 * New words in the signed-in app, the profile PDF and the error page, and nowhere else.
 * All of them are placeholders: pending Ebin.
 */

/** What is attached to a dimension without being relied on, as the start of a sentence. */
export const ATTACHED = {
  oneLink: "A link is attached", // pending Ebin
  links: "Links are attached", // pending Ebin
  oneFile: "A file is attached", // pending Ebin
  files: "Files are attached", // pending Ebin
  both: "Links and files are attached", // pending Ebin
} as const;
/** Ends the sentence below Stage 4. */
export const PROOF_REQUIRED_FROM = "Proof is required from Stage 4."; // pending Ebin
/** Ends the sentence from Stage 4, or when everything attached was rejected on review. */
export const NOT_RELIED_ON = "but not relied on for this stage"; // pending Ebin

/** Beside a disabled "Save override" button. */
export const OVERRIDE_SAME_AS_SYSTEM = "Choose a stage different from the system score."; // pending Ebin
/** The same, when an override is already in place: the button then compares with that override. */
export const OVERRIDE_SAME_AS_CURRENT = "Choose a stage different from the current override."; // pending Ebin

/** The page shown when a screen fails (src/components/patterns/error-boundary.tsx). */
export const ERROR_PAGE = {
  title: "Something went wrong.", // pending Ebin
  /** Followed by the public contact address (SITE.contactEmail) and a full stop. */
  body: "Try again, or write to", // pending Ebin
  /** The whole line when no contact address is set. */
  bodyNoContact: "Try again.", // pending Ebin
  retry: "Try again", // pending Ebin
  back: "Back to PAVE", // pending Ebin
} as const;

/** The founder's Submit step (src/founder/submit-gate.ts). A manager filling in never sees these. */
export const SUBMIT_GATE = {
  oneLeft: "1 question left", // pending Ebin
  /** After a number, e.g. "12 questions left". */
  manyLeft: "questions left", // pending Ebin
  jump: "Go to the first unanswered question", // pending Ebin
  /** On a question, once the founder has tried to submit or used the control above. */
  mark: "Not answered yet", // pending Ebin
  /** The same, for an earlier answer marked "Lost" with nothing written. */
  markLost: "Not answered yet: explain what was lost", // pending Ebin
  /** Read out after pressing Submit too early, following "N questions left." */
  marked: "Unanswered questions are now marked.", // pending Ebin
  /** In "Before you submit". */
  rule: "Every question needs an answer before you can submit. An answer without proof counts for less. Submitting locks this checkpoint; only your program manager can reopen it.", // pending Ebin
} as const;
