import { ATTACHED, NOT_RELIED_ON, PROOF_REQUIRED_FROM } from "@/content/app-copy";
import type { EvidenceRow } from "@/founder/api";
import { needsProof } from "@/lib/proof-rule";

/**
 * How the screens and the profile PDF word evidence that is attached but was not relied on. Wording
 * only: the scoring engine's own rationale, which is stored and compared, is never changed.
 */

type Item = { row: Pick<EvidenceRow, "kind" | "review_status">; used: boolean };

/** Shown when nothing was relied on and nothing is attached. */
export const NONE_RELIED_ON = "No evidence was relied on at this stage.";
/** How the engine ends its sentence for a stage carried by a written answer alone (src/scoring/engine.ts). */
const NO_PROOF_ATTACHED = "; no proof is attached.";

/** "A link is attached. Proof is required from Stage 4." Null when nothing is attached, or something was relied on. */
export function attachedNotReliedOn(evidence: Item[], stage: number): string | null {
  if (evidence.length === 0 || evidence.some((e) => e.used)) return null;
  const files = evidence.filter((e) => e.row.kind === "file").length;
  const links = evidence.length - files;
  const attached = files && links ? ATTACHED.both : files ? (files === 1 ? ATTACHED.oneFile : ATTACHED.files) : links === 1 ? ATTACHED.oneLink : ATTACHED.links;
  // Rejected on review, or already at a stage where proof is required: "from Stage 4" would be the wrong reason.
  const otherReason = needsProof(stage) || evidence.every((e) => e.row.review_status === "rejected");
  return otherReason ? `${attached}, ${NOT_RELIED_ON}.` : `${attached}. ${PROOF_REQUIRED_FROM}`;
}

/** The system rationale as shown to people: it never says "no proof is attached" beside an attached link or file. */
export function shownRationale(rationale: string, evidence: Item[]): string {
  // The engine writes that sentence for Stages 2 and 3 only, whatever stage is then held.
  const attached = attachedNotReliedOn(evidence, 3);
  return attached ? rationale.replace(NO_PROOF_ATTACHED, `. ${attached}`) : rationale;
}
