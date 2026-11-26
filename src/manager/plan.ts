import { DIMENSIONS, type DimensionCode } from "../../framework/schema";
import { QUESTIONS, VPAF } from "@/scoring/framework";
import type { DimensionResult } from "./compute";

/**
 * Drafts a 90-day plan from a checkpoint's results. It is weighted to the bottleneck: the lowest
 * dimension gets 4 actions and the next two lowest get 3 each. Each action is one piece of proof
 * the dimension's next stages need and does not have yet. The wording comes from the framework,
 * so the manager is expected to edit it before sharing.
 */

export interface DraftAction {
  dimension: DimensionCode;
  action: string;
  proof: string;
  owner: string;
  evidenceType: string | null;
  questionId: string | null;
}

export const ACTIONS_PER_DIMENSION = [4, 3, 3] as const;
export const DEFAULT_OWNER = "Founders";

const LABEL = new Map(VPAF.evidence_types.map((t) => [t.id, t.label]));

/** Dimensions from lowest to highest final stage, framework order on a tie. */
export function byNeed(dims: Record<DimensionCode, DimensionResult>): DimensionCode[] {
  return DIMENSIONS.map((d, i) => ({ code: d.code, stage: dims[d.code].finalStage, i }))
    .sort((a, b) => a.stage - b.stage || a.i - b.i)
    .map((d) => d.code);
}

function questionFor(dimension: DimensionCode, types: string[]): string | null {
  for (const t of types) {
    const q = QUESTIONS.questions.find((x) => x.dimension === dimension && x.evidence_types.includes(t));
    if (q) return q.id;
  }
  return null;
}

export function draftPlan(dims: Record<DimensionCode, DimensionResult>): DraftAction[] {
  const out: DraftAction[] = [];
  byNeed(dims)
    .slice(0, ACTIONS_PER_DIMENSION.length)
    .forEach((code, rank) => {
      const want = ACTIONS_PER_DIMENSION[rank]!;
      const result = dims[code];
      // Proof already held counts; weak or rejected proof does not, so it is planned again.
      const held = new Set(
        result.evidence.filter((e) => e.row.review_status === "accepted" || e.row.review_status === "pending").map((e) => e.row.evidence_type),
      );
      const cells = VPAF.dimensions.find((d) => d.code === code)!.stages.filter((s) => s.stage > result.finalStage);
      const actions: DraftAction[] = [];
      for (const cell of cells) {
        for (const group of cell.evidence_groups) {
          if (actions.length >= want) break;
          if (group.some((t) => held.has(t))) continue;
          actions.push({
            dimension: code,
            action: `Stage ${cell.stage}: ${cell.descriptor}`,
            proof: group.map((t) => LABEL.get(t) ?? t).join(" or "),
            owner: DEFAULT_OWNER,
            evidenceType: group[0] ?? null,
            questionId: questionFor(code, group),
          });
        }
      }
      out.push(...actions);
    });
  return out;
}

/** Ninety days after the checkpoint was submitted, as a date string. */
export function targetDate(submittedAt: string | null): string | null {
  if (!submittedAt) return null;
  const d = new Date(submittedAt);
  d.setUTCDate(d.getUTCDate() + 90);
  return d.toISOString().slice(0, 10);
}
