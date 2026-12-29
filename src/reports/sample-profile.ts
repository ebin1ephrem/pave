// The sample Venture Progression Profile, for the public site once approved. Everything here is invented:
// "Example Startup" in "Example Accelerator, Cohort 1" does not exist. Only the answers and proof below are fixed;
// stages, rationale, evidence lists and next actions all come from the scoring engine and
// startupProfile(), so the wording is the app's own.

import type { Checkpoint, CheckpointData, CheckpointType, EvidenceRow, ResponseRow } from "@/founder/api";
import { computeEnrollment } from "@/manager/compute";
import type { StartupResult } from "@/manager/results";
import type { DimensionCode } from "../../framework/schema";
import { FRAMEWORK_VERSION, QUESTIONS } from "@/scoring/framework";
import { startupProfile, type StartupProfile } from "./content";
import type { Meta } from "./pdf";

export const SAMPLE_STARTUP = "Example Startup";
export const SAMPLE_PROGRAM = "Example Accelerator, Cohort 1";
/** The report code printed in the sample's footer. */
export const SAMPLE_CODE = "SAMPLE-1";
/** Fixed, so the file is the same every time it is built. */
export const SAMPLE_GENERATED_AT = new Date("2026-12-01T09:00:00Z");
export const SAMPLE_FILE_NAME = "pave-sample-profile-example-startup.pdf";

/** What the renderer needs besides the profile. `sample` marks every page as fictional. */
export const sampleMeta = (): Meta => ({
  code: SAMPLE_CODE,
  generatedAt: SAMPLE_GENERATED_AT,
  frameworkVersion: FRAMEWORK_VERSION,
  sample: true,
});

/**
 * One answer, and the proof attached to it, accepted on review: true for the question's first kind of
 * evidence, or the kinds by name. Answers without proof are claims only.
 */
type Answer = [questionId: string, optionId: string, proof?: true | string[]];

/** Benchmark: a working build and some customer conversations; the rest is early. */
const BENCHMARK: Answer[] = [
  ["cus.segment_clarity", "one_group_named", true],
  ["cus.conversations", "several", true],
  ["prd.build_plan", "buildable_plan", true],
  ["prd.what_exists", "works_in_own_tests", ["demo_media"]],
  ["prd.testing_done", "measured", true],
  ["biz.who_pays", "written", true],
  ["mot.hard_to_copy", "not_written"],
  ["mot.existing_check", "started", true],
  ["mot.ownership", "not_discussed"],
  ["tea.core_team", "core_team_partial", true],
  ["cap.runway_view", "budget", true],
  ["cap.pitch", "partial"],
];

/**
 * Endline: customers, product, model and team have moved. Moat has not: what is new is written down,
 * but nobody has signed who owns it, so it is the bottleneck. Proof from Benchmark carries over.
 */
const ENDLINE: Answer[] = [
  ["cus.segment_clarity", "confirmed_by_interviews"],
  ["cus.conversations", "many"],
  ["cus.pattern", "pattern_logged", true],
  ["cus.written_offer", "written_and_shared", true],
  ["cus.user_testing", "feedback_changed_something", ["user_test_record", "change_record"]],
  ["prd.what_exists", "works_near_real_use", ["field_trial_log"]],
  ["prd.testing_done", "retested", true],
  ["prd.iteration", "changed_and_retested"],
  ["prd.environment", "external_site"],
  ["biz.who_pays", "written"],
  ["biz.cost_and_price", "own_estimates", true],
  ["biz.price_tested", "adjusted", ["price_discussion_record", "revised_model"]],
  ["mot.hard_to_copy", "written", true],
  ["mot.existing_check", "started"],
  ["mot.ownership", "verbal"],
  ["tea.core_team", "roles_owned"],
  ["tea.gaps", "written", true],
  ["tea.rhythm", "weekly_recorded", true],
  ["cap.runway_view", "budget"],
  ["cap.pitch", "complete", true],
  ["cap.milestones", "listed", true],
];

const checkpoint = (type: CheckpointType, submittedAt: string): Checkpoint => ({
  id: `sample-${type}`,
  type,
  status: "submitted",
  submitted_at: submittedAt,
});

/** The kinds of proof attached to an answer. Throws if the question does not take one of them. */
function proofTypes(questionId: string, proof: true | string[]): string[] {
  const allowed = QUESTIONS.questions.find((q) => q.id === questionId)?.evidence_types ?? [];
  const types = proof === true ? allowed.slice(0, 1) : proof;
  if (types.length === 0 || types.some((t) => !allowed.includes(t))) throw new Error(`No such evidence type for ${questionId}`);
  return types;
}

function data(checkpointId: string, answers: Answer[]): CheckpointData {
  const responses: ResponseRow[] = answers.map(([question_id, option_id]) => ({ question_id, option_id, narrative: null, carry_status: null }));
  const evidence: EvidenceRow[] = answers.flatMap(([question_id, , proof]) =>
    proof
      ? proofTypes(question_id, proof).map((evidence_type) => ({
          id: `${checkpointId}-${question_id}-${evidence_type}`,
          checkpoint_id: checkpointId,
          kind: "link" as const,
          url: "https://example.org/sample",
          storage_path: null,
          file_name: null,
          evidence_type,
          dimension: question_id.split(".")[0]!.toUpperCase() as DimensionCode,
          question_id,
          review_status: "accepted" as const,
          review_note: null,
        }))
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
