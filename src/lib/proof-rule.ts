// The proof rule (Merstra, 14 Dec 2026; restated 22 Dec 2026): a real written answer covers
// Stages 2 and 3; an attached proof is required from Stage 4. The scoring engine applies it
// (src/scoring/engine.ts, writtenCovers); the screen counts use this so they agree with it.

/** The first stage at which an attached proof is required. */
export const PROOF_FROM_STAGE = 4;

/** The rule in plain words, for the signed-in screens where stages are shown. */
export const PROOF_RULE = "Stages 2 and 3 are answered in writing. From Stage 4 an attached proof is required.";

/** Whether an answer at this stage counts as needing an attached proof. */
export const needsProof = (stage: number | null | undefined): boolean => stage != null && stage >= PROOF_FROM_STAGE;
