import { DIMENSIONS, type DimensionCode } from "../../framework/schema";
import {
  CHECKPOINT_ORDER,
  type Checkpoint,
  type CheckpointData,
  type CheckpointType,
  type EvidenceRow,
} from "@/founder/api";
import { scoreCheckpoint, unprovenSentence, type DimensionScore, type EvidenceInput, type Submission } from "@/scoring/engine";
import { FRAMEWORK_VERSION, QUESTIONS, VPAF } from "@/scoring/framework";
import { needsProof } from "@/lib/proof-rule";

/**
 * Pure computation behind every results screen: scores each submitted checkpoint of one
 * enrollment in order, anchored on the previous checkpoint's final stage, decides which stored
 * score and override apply, and lists evidence gaps. No I/O: the loader feeds it rows.
 */

export interface StoredScore {
  id: string;
  checkpoint_id: string;
  dimension: DimensionCode;
  system_stage: number;
  confidence: string;
  rationale: string;
  anchor_stage: number | null;
  framework_version: string;
  computed_at: string;
}

export interface StoredOverride {
  id: string;
  score_id: string;
  checkpoint_id: string;
  dimension: DimensionCode;
  manager_stage: number;
  justification: string;
  author: string;
  created_at: string;
}

export interface NewScoreRow {
  checkpoint_id: string;
  dimension: DimensionCode;
  system_stage: number;
  confidence: string;
  rationale: string;
  anchor_stage: number | null;
  evidence_used: unknown;
  evidence_missing: unknown;
  framework_version: string;
}

export interface DimensionEvidence {
  row: EvidenceRow;
  /** The earlier checkpoint it was carried from, or null when attached at this checkpoint. */
  carriedFrom: CheckpointType | null;
  /** True when the scoring engine relied on it. */
  used: boolean;
}

export interface DimensionResult {
  dimension: DimensionCode;
  system: DimensionScore;
  /** Id of the stored score row matching this result; null until it has been saved. */
  scoreId: string | null;
  /** The latest override, when it was made on the current system score. */
  override: StoredOverride | null;
  /** The latest override when it was made on an earlier system score, so no longer applies. */
  staleOverride: StoredOverride | null;
  overrides: StoredOverride[];
  finalStage: number;
  evidence: DimensionEvidence[];
}

/**
 * missing, weak, rejected: an answer above Stage 1 whose own proof is missing, only weak, or rejected.
 * unproven_below: an awarded stage with stages below it that have no proof of their own (rule 12 in
 * docs/scoring.md); one per dimension, on submitted checkpoints only.
 */
export type GapIssue = "missing" | "weak" | "rejected" | "unproven_below";

export interface Gap {
  checkpointId: string;
  checkpointType: CheckpointType;
  checkpointStatus: Checkpoint["status"];
  dimension: DimensionCode;
  questionId: string;
  questionText: string;
  answer: string;
  claimedStage: number;
  issue: GapIssue;
  evidenceTypes: string[];
  /** unproven_below only: the stages below the awarded one with no proof of their own. */
  unprovenStages?: number[];
  /** unproven_below only: the highest stage with no gap below it, which a manager may lower to. */
  unbrokenStage?: number;
}

export interface CheckpointResult {
  checkpoint: Checkpoint;
  data: CheckpointData;
  /** Null until the checkpoint is submitted. */
  dims: Record<DimensionCode, DimensionResult> | null;
  gaps: Gap[];
}

export interface EnrollmentInput {
  checkpoints: Checkpoint[];
  data: Record<string, CheckpointData>;
  scores: StoredScore[];
  overrides: StoredOverride[];
}

export interface EnrollmentComputation {
  checkpoints: Partial<Record<CheckpointType, CheckpointResult>>;
  /** System scores that differ from the latest stored ones and should be saved. */
  toInsert: NewScoreRow[];
}

const isSubmitted = (c: Checkpoint) => c.status === "submitted" || c.status === "reviewed";
const QUESTION = new Map(QUESTIONS.questions.map((q) => [q.id, q]));

const toEvidenceInput = (e: EvidenceRow, carried: boolean): EvidenceInput => ({
  id: e.id,
  dimension: e.dimension,
  evidenceType: e.evidence_type,
  questionId: e.question_id,
  review: e.review_status,
  label: e.file_name ?? undefined,
  carried,
});

/** Two results are the same score when every stored field matches. */
function sameScore(stored: StoredScore, s: DimensionScore): boolean {
  return (
    stored.system_stage === s.stage &&
    stored.confidence === s.confidence &&
    stored.rationale === s.rationale &&
    (stored.anchor_stage ?? null) === (s.anchorStage ?? null) &&
    stored.framework_version === FRAMEWORK_VERSION
  );
}

const newest = <T extends { created_at?: string; computed_at?: string }>(rows: T[]) =>
  [...rows].sort((a, b) => (b.created_at ?? b.computed_at ?? "").localeCompare(a.created_at ?? a.computed_at ?? ""));

/**
 * Claims whose proof is missing, only weak, or rejected. Stages 2 and 3 are answered in writing,
 * so there a missing or rejected proof is not a gap; proof reviewed as weak still is, because the
 * engine scores the stage one lower for it. From Stage 4 every issue counts.
 */
export function findGaps(
  checkpoint: Checkpoint,
  data: CheckpointData,
  carried: { row: EvidenceRow; from: CheckpointType }[],
): Gap[] {
  const lost = new Set(data.responses.filter((r) => r.carry_status === "lost").map((r) => r.question_id));
  const gaps: Gap[] = [];
  for (const r of data.responses) {
    const q = QUESTION.get(r.question_id);
    const option = q?.options.find((o) => o.id === r.option_id);
    if (!q || !option || option.stage === null || option.stage < 2) continue;
    const items = [
      ...data.evidence.filter((e) => e.question_id === q.id),
      ...(lost.has(q.id) ? [] : carried.filter((c) => c.row.question_id === q.id).map((c) => c.row)),
    ];
    const usable = items.filter((e) => e.review_status !== "rejected");
    let issue: GapIssue | null = null;
    if (usable.length === 0) issue = items.length > 0 ? "rejected" : "missing";
    else if (usable.every((e) => e.review_status === "weak")) issue = "weak";
    if (!issue) continue;
    if (issue !== "weak" && !needsProof(option.stage)) continue;
    gaps.push({
      checkpointId: checkpoint.id,
      checkpointType: checkpoint.type,
      checkpointStatus: checkpoint.status,
      dimension: q.dimension as DimensionCode,
      questionId: q.id,
      questionText: q.text,
      answer: option.label,
      claimedStage: option.stage,
      issue,
      evidenceTypes: q.evidence_types,
    });
  }
  return gaps;
}

const STAGE_PROOF = new Map(
  VPAF.dimensions.flatMap((d) => d.stages.map((s) => [`${d.code}:${s.stage}`, s.evidence_groups.flat()] as const)),
);

/**
 * One unproven_below gap per dimension whose awarded system stage has unproven stages below it.
 * The engine decides which stages those are: only when the awarded stage passed its own proof
 * test, at the held stage when it was held, and never Stages 2 or 3 when a real written answer
 * covers them. The proof types listed are every type the
 * unproven stages' tests accept, from the framework.
 */
export function unprovenGaps(checkpoint: Checkpoint, dims: Record<DimensionCode, DimensionResult>): Gap[] {
  const gaps: Gap[] = [];
  for (const { code } of DIMENSIONS) {
    const s = dims[code].system;
    if (s.unprovenBelow.length === 0) continue;
    const types: string[] = [];
    for (const stage of s.unprovenBelow) for (const t of STAGE_PROOF.get(`${code}:${stage}`) ?? []) if (!types.includes(t)) types.push(t);
    gaps.push({
      checkpointId: checkpoint.id,
      checkpointType: checkpoint.type,
      checkpointStatus: checkpoint.status,
      dimension: code,
      questionId: `unproven_below:${code}`,
      questionText: unprovenSentence(s.unprovenBelow),
      answer: "Awarded",
      claimedStage: s.stage,
      issue: "unproven_below",
      evidenceTypes: types,
      unprovenStages: s.unprovenBelow,
      unbrokenStage: s.unbrokenStage,
    });
  }
  return gaps;
}

export function computeEnrollment(input: EnrollmentInput): EnrollmentComputation {
  const ordered = [...input.checkpoints].sort((a, b) => CHECKPOINT_ORDER.indexOf(a.type) - CHECKPOINT_ORDER.indexOf(b.type));
  const out: EnrollmentComputation = { checkpoints: {}, toInsert: [] };
  let previousFinal: Partial<Record<DimensionCode, number>> | null = null;
  let carried: { row: EvidenceRow; from: CheckpointType }[] = [];

  for (const checkpoint of ordered) {
    const data = input.data[checkpoint.id] ?? { responses: [], evidence: [] };
    const result: CheckpointResult = { checkpoint, data, dims: null, gaps: findGaps(checkpoint, data, carried) };
    out.checkpoints[checkpoint.type] = result;
    if (!isSubmitted(checkpoint)) continue;

    const submission: Submission = {
      answers: data.responses.map((r) => ({ questionId: r.question_id, optionId: r.option_id, narrative: r.narrative, carry: r.carry_status })),
      evidence: data.evidence.map((e) => toEvidenceInput(e, false)),
    };
    if (previousFinal) {
      submission.anchors = {};
      submission.declines = {};
      for (const { code } of DIMENSIONS) {
        const stage = previousFinal[code];
        if (stage === undefined) continue;
        submission.anchors[code] = {
          stage,
          evidence: carried.filter((c) => c.row.dimension === code).map((c) => toEvidenceInput(c.row, true)),
        };
      }
      // A founder marking an earlier answer as lost, with an explanation, is an explicit decline.
      for (const r of data.responses) {
        if (r.carry_status !== "lost" || !r.narrative) continue;
        const dimension = QUESTION.get(r.question_id)?.dimension as DimensionCode | undefined;
        if (dimension && !submission.declines[dimension]) submission.declines[dimension] = { reason: "loss", note: r.narrative };
      }
    }

    const scores = scoreCheckpoint(VPAF, QUESTIONS, submission);
    const dims = {} as Record<DimensionCode, DimensionResult>;
    for (const s of scores) {
      const latest = newest(input.scores.filter((x) => x.checkpoint_id === checkpoint.id && x.dimension === s.dimension))[0];
      const scoreId = latest && sameScore(latest, s) ? latest.id : null;
      if (!scoreId) {
        out.toInsert.push({
          checkpoint_id: checkpoint.id,
          dimension: s.dimension,
          system_stage: s.stage,
          confidence: s.confidence,
          rationale: s.rationale,
          anchor_stage: s.anchorStage,
          evidence_used: s.evidenceUsed,
          evidence_missing: s.evidenceMissing,
          framework_version: FRAMEWORK_VERSION,
        });
      }
      const overrides = newest(input.overrides.filter((o) => o.checkpoint_id === checkpoint.id && o.dimension === s.dimension));
      const latestOverride = overrides[0] ?? null;
      const applies = !!latestOverride && !!scoreId && latestOverride.score_id === scoreId;
      const usedIds = new Set(s.evidenceUsed.map((e) => e.id));
      dims[s.dimension] = {
        dimension: s.dimension,
        system: s,
        scoreId,
        override: applies ? latestOverride : null,
        staleOverride: latestOverride && !applies ? latestOverride : null,
        overrides,
        finalStage: applies ? latestOverride!.manager_stage : s.stage,
        evidence: [
          ...carried.filter((c) => c.row.dimension === s.dimension).map((c) => ({ row: c.row, carriedFrom: c.from, used: usedIds.has(c.row.id) })),
          ...data.evidence.filter((e) => e.dimension === s.dimension).map((row) => ({ row, carriedFrom: null, used: usedIds.has(row.id) })),
        ],
      };
    }
    result.dims = dims;
    result.gaps.push(...unprovenGaps(checkpoint, dims));
    previousFinal = Object.fromEntries(DIMENSIONS.map((d) => [d.code, dims[d.code].finalStage]));

    const lost = new Set(data.responses.filter((r) => r.carry_status === "lost").map((r) => r.question_id));
    carried = [
      ...carried.filter((c) => !(c.row.question_id && lost.has(c.row.question_id))),
      ...data.evidence.map((row) => ({ row, from: checkpoint.type })),
    ];
  }
  return out;
}

/** The latest submitted checkpoint, which is what "where the startup stands now" means. */
export function latestSubmitted(results: Partial<Record<CheckpointType, CheckpointResult>>): CheckpointResult | null {
  for (const type of [...CHECKPOINT_ORDER].reverse()) {
    const r = results[type];
    if (r?.dims) return r;
  }
  return null;
}

/** The lowest final stage, first in framework order on a tie. */
export function bottleneckOf(dims: Record<DimensionCode, DimensionResult>): DimensionResult {
  return DIMENSIONS.map((d) => dims[d.code]).reduce((low, d) => (d.finalStage < low.finalStage ? d : low));
}

export function averageStage(dims: Record<DimensionCode, DimensionResult>): number {
  return DIMENSIONS.reduce((t, d) => t + dims[d.code].finalStage, 0) / DIMENSIONS.length;
}
