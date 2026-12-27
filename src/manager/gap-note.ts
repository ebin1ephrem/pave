import type { Gap } from "./compute";

/**
 * The default note a manager sends founders when requesting evidence for a gap. Proof labels are
 * readable names, e.g. "Conversation notes". Stages are numbers only.
 */
export function gapRequestNote(gap: Gap, dimensionName: string, proofLabels: string[]): string {
  if (gap.issue === "unproven_below") {
    const stages = gap.unprovenStages ?? [];
    const which = stages.length === 1 ? `Stage ${stages[0]}` : `Stages ${stages.slice(0, -1).join(", ")} and ${stages[stages.length - 1]}`;
    return `${dimensionName} is at Stage ${gap.claimedStage}, but ${gap.questionText.charAt(0).toLowerCase()}${gap.questionText.slice(1)} Please attach proof for ${which}, for example: ${proofLabels.join(", ")}.`;
  }
  return `For “${gap.questionText}” you answered “${gap.answer}”. Please attach one of: ${proofLabels.join(", ")}.`;
}
