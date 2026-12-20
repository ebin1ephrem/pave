// The sample Venture Progression Profile offered on the public site. Everything here is invented:
// "Sample startup" in "Sample program" does not exist. Only the answers and proof below are fixed;
// stages, rationale, evidence lists and next actions all come from the scoring engine and
// startupProfile(), so the wording is the app's own.

import type { Checkpoint, CheckpointData, CheckpointType, EvidenceRow, ResponseRow } from "@/founder/api";
import { computeEnrollment } from "@/manager/compute";
import type { StartupResult } from "@/manager/results";
import type { DimensionCode } from "../../framework/schema";
import { QUESTIONS } from "@/scoring/framework";
import { startupProfile, type StartupProfile } from "./content";

export const SAMPLE_STARTUP = "Sample startup";
export const SAMPLE_PROGRAM = "Sample program";
/** The report code printed in the sample's footer. */
export const SAMPLE_CODE = "SAMPLE-1";
/** Fixed, so the file is the same every time it is built. */
export const SAMPLE_GENERATED_AT = new Date("2026-12-01T09:00:00Z");
export const SAMPLE_FILE_NAME = "pave-sample-profile-v1.pdf";

/**
 * One answer, and whether proof is attached: the question's first kind of evidence, accepted on
 * review. Unproven answers are claims only.
 */
type Answer = [questionId: string, optionId: string, proven?: true];

/** Benchmark: early, mostly beliefs and first steps. */
const BENCHMARK: Answer[] = [
  ["cus.segment_clarity", "mixed_answers"],
  ["cus.conversations", "a_few", true],
  ["prd.what_exists", "first_build", true],
  ["prd.testing_done", "informal"],
  ["biz.who_pays", "written", true],
  ["mot.hard_to_copy", "not_written"],
  ["mot.ownership", "not_discussed"],
  ["tea.core_team", "in_talks"],
  ["cap.runway_view", "budget", true],
  ["cap.pitch", "partial"],
];

/** Endline: the same startup after the program, with more of its claims proven. */
const ENDLINE: Answer[] = [
  ["cus.segment_clarity", "confirmed_by_interviews", true],
  ["cus.conversations", "many", true],
  ["cus.pattern", "pattern_logged", true],
  ["prd.what_exists", "works_in_own_tests", true],
  ["prd.testing_done", "measured", true],
  ["prd.key_measure", "measured_own_tests", true],
  ["biz.who_pays", "written", true],
  ["biz.cost_and_price", "own_estimates", true],
  ["biz.price_tested", "shared_no_change"],
  ["mot.hard_to_copy", "not_written"],
  ["mot.existing_check", "started", true],
  ["mot.ownership", "verbal"],
  ["tea.core_team", "core_team_partial", true],
  ["tea.gaps", "informal"],
  ["tea.rhythm", "unwritten"],
  ["cap.runway_view", "budget", true],
  ["cap.pitch", "complete", true],
  ["cap.milestones", "listed", true],
];

const checkpoint = (type: CheckpointType, submittedAt: string): Checkpoint => ({
  id: `sample-${type}`,
  type,
  status: "submitted",
  submitted_at: submittedAt,
});

function proofType(questionId: string): string {
  const type = QUESTIONS.questions.find((q) => q.id === questionId)?.evidence_types[0];
  if (!type) throw new Error(`No evidence type for ${questionId}`);
  return type;
}

function data(checkpointId: string, answers: Answer[]): CheckpointData {
  const responses: ResponseRow[] = answers.map(([question_id, option_id]) => ({ question_id, option_id, narrative: null, carry_status: null }));
  const evidence: EvidenceRow[] = answers.flatMap(([question_id, , proven], i) =>
    proven
      ? [{
          id: `${checkpointId}-proof-${i}`,
          checkpoint_id: checkpointId,
          kind: "link" as const,
          url: "https://example.org/sample",
          storage_path: null,
          file_name: null,
          evidence_type: proofType(question_id),
          dimension: question_id.split(".")[0]!.toUpperCase() as DimensionCode,
          question_id,
          review_status: "accepted" as const,
          review_note: null,
        }]
      : [],
  );
  return { responses, evidence };
}

/** The sample startup's two checkpoints, scored by the engine. */
export function sampleStartupResult(): StartupResult {
  const benchmark = checkpoint("benchmark", "2026-02-12T10:00:00Z");
  const endline = checkpoint("endline", "2026-11-20T10:00:00Z");
  const computed = computeEnrollment({
    checkpoints: [benchmark, endline],
    data: { [benchmark.id]: data(benchmark.id, BENCHMARK), [endline.id]: data(endline.id, ENDLINE) },
    scores: [],
    overrides: [],
  });
  return {
    ...computed,
    enrollmentId: "sample-enrollment",
    startupId: "sample-startup",
    name: SAMPLE_STARTUP,
    sector: null,
    programId: "sample-program",
    programName: SAMPLE_PROGRAM,
    checkpointSetup: "benchmark_endline",
    tenantId: "sample-tenant",
    tenantName: null,
    enrollmentStatus: "active",
  };
}

/** The sample profile at Endline, with the Benchmark to Endline change. */
export function sampleProfile(): StartupProfile {
  return startupProfile(sampleStartupResult(), "endline", null);
}
