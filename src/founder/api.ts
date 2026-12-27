import type { DimensionCode } from "../../framework/schema";
import { supabase } from "@/lib/supabase";
import {
  scoreCheckpoint,
  type CarryStatus,
  type DimensionScore,
  type EvidenceInput,
  type ReviewStatus,
  type Submission,
} from "@/scoring/engine";
import { FRAMEWORK_VERSION, QUESTIONS, VPAF } from "@/scoring/framework";
import { SaveRefusedError } from "./autosave";

export type CheckpointType = "benchmark" | "midline" | "endline";
export type CheckpointStatus = "not_started" | "in_progress" | "submitted" | "reviewed";
export const CHECKPOINT_ORDER: CheckpointType[] = ["benchmark", "midline", "endline"];
export const CHECKPOINT_LABEL: Record<CheckpointType, string> = {
  benchmark: "Benchmark",
  midline: "Midline",
  endline: "Endline",
};

/**
 * Which checkpoints a program runs. Benchmark is always on. A Benchmark-only program is a one-off
 * evaluation: its single checkpoint is shown as "Evaluation" and becomes "Benchmark" again as soon
 * as Midline or Endline is switched on. Switched-off checkpoints keep their data but are hidden.
 */
export type CheckpointSetup = "evaluation" | "benchmark_endline" | "full";
export const CHECKPOINT_SETUPS: { value: CheckpointSetup; label: string; description: string }[] = [
  { value: "full", label: "Benchmark, Midline and Endline", description: "The full program: a starting point, a mid-point check and a final assessment." },
  { value: "benchmark_endline", label: "Benchmark and Endline", description: "A starting point and a final assessment, with no mid-point check." },
  { value: "evaluation", label: "Evaluation only", description: "A single assessment, for example to evaluate startups before selection. No change is reported." },
];

export function enabledCheckpoints(setup: CheckpointSetup = "full"): CheckpointType[] {
  return CHECKPOINT_ORDER.filter((t) => t === "benchmark" || (t === "endline" && setup !== "evaluation") || (t === "midline" && setup === "full"));
}

export function checkpointLabel(type: CheckpointType, setup: CheckpointSetup = "full"): string {
  return type === "benchmark" && setup === "evaluation" ? "Evaluation" : CHECKPOINT_LABEL[type];
}

/** True when the program runs an Endline, so Benchmark to Endline change can be reported. */
export function reportsChange(setup: CheckpointSetup = "full"): boolean {
  return enabledCheckpoints(setup).includes("endline");
}

/** The switched-on checkpoint after `type`, or null when `type` is the program's last. */
export function nextCheckpoint(type: CheckpointType, setup: CheckpointSetup = "full"): CheckpointType | null {
  const on = enabledCheckpoints(setup);
  const i = on.indexOf(type);
  return i < 0 ? null : (on[i + 1] ?? null);
}

export interface Checkpoint {
  id: string;
  type: CheckpointType;
  status: CheckpointStatus;
  submitted_at: string | null;
}

export interface Window {
  is_open: boolean;
  due_date: string | null;
}

export interface Enrollment {
  id: string;
  tenant_id: string;
  program_id: string;
  startupName: string;
  setup: CheckpointSetup;
  /** Switched-on checkpoints only, in order. */
  checkpoints: Checkpoint[];
  /** Whether each checkpoint is open for founders, set by the program manager. */
  windows: Partial<Record<CheckpointType, Window>>;
}

export interface ResponseRow {
  question_id: string;
  option_id: string | null;
  narrative: string | null;
  carry_status: CarryStatus | null;
  entered_by_manager?: boolean;
}

export interface EvidenceRow {
  id: string;
  checkpoint_id: string;
  kind: "file" | "link";
  url: string | null;
  storage_path: string | null;
  file_name: string | null;
  evidence_type: string;
  dimension: DimensionCode;
  question_id: string | null;
  review_status: ReviewStatus;
  review_note: string | null;
}

export interface CheckpointData {
  responses: ResponseRow[];
  evidence: EvidenceRow[];
}

export const MAX_FILE_BYTES = 10 * 1024 * 1024;
export const ACCEPTED_FILE_TYPES = [
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/webp",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "text/csv",
  "text/plain",
];

function db() {
  if (!supabase) throw new Error("PAVE is not connected to its database.");
  return supabase;
}

function fail(error: { message: string } | null): void {
  if (error) throw new Error(error.message);
}

const ENROLLMENT_COLUMNS = "id, tenant_id, program_id, startups(name), programs(checkpoint_setup), checkpoints(id, type, status, submitted_at)";

async function toEnrollment(data: unknown): Promise<Enrollment | null> {
  if (!data) return null;
  const row = data as {
    id: string;
    tenant_id: string;
    program_id: string;
    startups: { name: string } | null;
    programs: { checkpoint_setup: CheckpointSetup } | null;
    checkpoints: Checkpoint[];
  };
  const setup = row.programs?.checkpoint_setup ?? "full";
  const enabled = enabledCheckpoints(setup);
  const windows = await db().from("checkpoint_windows").select("type, is_open, due_date").eq("program_id", row.program_id);
  fail(windows.error);
  return {
    id: row.id,
    tenant_id: row.tenant_id,
    program_id: row.program_id,
    startupName: row.startups?.name ?? "Your startup",
    setup,
    checkpoints: row.checkpoints.filter((c) => enabled.includes(c.type)).sort((a, b) => CHECKPOINT_ORDER.indexOf(a.type) - CHECKPOINT_ORDER.indexOf(b.type)),
    windows: Object.fromEntries(
      ((windows.data ?? []) as ({ type: CheckpointType } & Window)[]).filter((w) => enabled.includes(w.type)).map((w) => [w.type, { is_open: w.is_open, due_date: w.due_date }]),
    ),
  };
}

/** The signed-in founder's enrollment in a program, with its three checkpoints. Null if there is none. */
export async function loadEnrollment(programId: string): Promise<Enrollment | null> {
  const { data, error } = await db().from("enrollments").select(ENROLLMENT_COLUMNS).eq("program_id", programId).limit(1).maybeSingle();
  fail(error);
  return toEnrollment(data);
}

/** One enrollment by id, for a manager filling in an assessment on a founder's behalf. */
export async function loadEnrollmentById(enrollmentId: string): Promise<Enrollment | null> {
  const { data, error } = await db().from("enrollments").select(ENROLLMENT_COLUMNS).eq("id", enrollmentId).maybeSingle();
  fail(error);
  return toEnrollment(data);
}

export async function loadCheckpointData(checkpointId: string): Promise<CheckpointData> {
  const [responses, evidence] = await Promise.all([
    db().from("responses").select("question_id, option_id, narrative, carry_status, entered_by_manager").eq("checkpoint_id", checkpointId),
    db()
      .from("evidence")
      .select("id, checkpoint_id, kind, url, storage_path, file_name, evidence_type, dimension, question_id, review_status, review_note")
      .eq("checkpoint_id", checkpointId)
      .order("created_at"),
  ]);
  fail(responses.error);
  fail(evidence.error);
  return { responses: (responses.data ?? []) as ResponseRow[], evidence: (evidence.data ?? []) as EvidenceRow[] };
}

/** Postgres "insufficient privilege": row-level security refused the write. */
const REFUSED = "42501";

function failSave(error: { message: string; code?: string } | null): void {
  if (error?.code === REFUSED) throw new SaveRefusedError(error.message);
  fail(error);
}

/**
 * Saves one answer. A question with nothing chosen, written or carried is stored as no row at all.
 * Throws SaveRefusedError when the database refuses the change (checkpoint closed or submitted).
 */
export async function saveResponse(checkpointId: string, row: ResponseRow, asManager = false): Promise<void> {
  const empty = !row.option_id && !row.narrative?.trim() && !row.carry_status;
  if (empty) {
    // A refused delete is not an error in Postgres: it just removes no rows. So ask for the deleted
    // rows back, and when there are none, look for the row. Still there means the clear was refused;
    // gone means there was nothing to clear (an answer that was never saved).
    const deleted = await db().from("responses").delete().eq("checkpoint_id", checkpointId).eq("question_id", row.question_id).select("question_id");
    failSave(deleted.error);
    if ((deleted.data ?? []).length > 0) return;
    const left = await db().from("responses").select("question_id").eq("checkpoint_id", checkpointId).eq("question_id", row.question_id).maybeSingle();
    fail(left.error);
    if (left.data) throw new SaveRefusedError("This answer could not be cleared.");
    return;
  }
  const { error } = await db()
    .from("responses")
    .upsert(
      {
        checkpoint_id: checkpointId,
        question_id: row.question_id,
        option_id: row.option_id,
        narrative: row.narrative?.trim() ? row.narrative : null,
        carry_status: row.carry_status,
        entered_by_manager: asManager,
      },
      { onConflict: "checkpoint_id,question_id" },
    );
  failSave(error);
}

interface NewEvidence {
  checkpointId: string;
  questionId: string;
  dimension: DimensionCode;
  evidenceType: string;
}

export async function addLinkEvidence(target: NewEvidence, url: string): Promise<EvidenceRow> {
  const { data, error } = await db()
    .from("evidence")
    .insert({
      checkpoint_id: target.checkpointId,
      kind: "link",
      url,
      evidence_type: target.evidenceType,
      dimension: target.dimension,
      question_id: target.questionId,
    })
    .select()
    .single();
  fail(error);
  return data as EvidenceRow;
}

export function checkFile(file: File): string | null {
  if (file.size > MAX_FILE_BYTES) return "That file is over 10 MB. Compress it, or paste a link to it instead.";
  if (!ACCEPTED_FILE_TYPES.includes(file.type)) {
    return "That file type is not accepted. Use PDF, an image, Word, Excel, PowerPoint, CSV or plain text.";
  }
  return null;
}

export async function addFileEvidence(target: NewEvidence, enrollment: Enrollment, file: File): Promise<EvidenceRow> {
  const safeName = file.name.replace(/[^A-Za-z0-9._-]+/g, "_").slice(-80);
  const path = `${enrollment.tenant_id}/${enrollment.id}/${target.checkpointId}/${crypto.randomUUID()}-${safeName}`;
  const upload = await db().storage.from("evidence").upload(path, file, { contentType: file.type });
  fail(upload.error);
  const { data, error } = await db()
    .from("evidence")
    .insert({
      checkpoint_id: target.checkpointId,
      kind: "file",
      storage_path: path,
      file_name: file.name,
      evidence_type: target.evidenceType,
      dimension: target.dimension,
      question_id: target.questionId,
    })
    .select()
    .single();
  if (error) {
    await db().storage.from("evidence").remove([path]);
    fail(error);
  }
  return data as EvidenceRow;
}

export async function removeEvidence(item: EvidenceRow): Promise<void> {
  const { error } = await db().from("evidence").delete().eq("id", item.id);
  fail(error);
  if (item.storage_path) await db().storage.from("evidence").remove([item.storage_path]);
}

/** A short-lived link to open a private evidence file. */
export async function evidenceHref(item: EvidenceRow): Promise<string | null> {
  if (item.kind === "link") return item.url;
  if (!item.storage_path) return null;
  const { data } = await db().storage.from("evidence").createSignedUrl(item.storage_path, 300);
  return data?.signedUrl ?? null;
}

export async function submitCheckpoint(checkpointId: string): Promise<void> {
  const { error } = await db().rpc("submit_checkpoint", { _checkpoint: checkpointId, _framework_version: FRAMEWORK_VERSION });
  fail(error);
}

const toEvidenceInput = (e: EvidenceRow): EvidenceInput => ({
  id: e.id,
  dimension: e.dimension,
  evidenceType: e.evidence_type,
  questionId: e.question_id,
  review: e.review_status,
  label: e.file_name ?? undefined,
});

/**
 * Scores a chain of checkpoints in order. Each one is anchored on the one before it, and proof
 * from earlier checkpoints is carried forward. Returns the scores of the last checkpoint given.
 */
export function scoreChain(chain: CheckpointData[]): DimensionScore[] {
  let previous: DimensionScore[] | null = null;
  let carried: EvidenceInput[] = [];
  let scores: DimensionScore[] = [];
  for (const data of chain) {
    const submission: Submission = {
      answers: data.responses.map((r) => ({
        questionId: r.question_id,
        optionId: r.option_id,
        narrative: r.narrative,
        carry: r.carry_status,
      })),
      evidence: data.evidence.map(toEvidenceInput),
    };
    if (previous) {
      submission.anchors = {};
      submission.declines = {};
      for (const p of previous) {
        submission.anchors[p.dimension] = { stage: p.stage, evidence: carried.filter((e) => e.dimension === p.dimension) };
      }
      // A founder marking an earlier answer as lost, with an explanation, is an explicit decline.
      for (const r of data.responses) {
        if (r.carry_status !== "lost" || !r.narrative) continue;
        const dimension = QUESTIONS.questions.find((q) => q.id === r.question_id)?.dimension;
        if (dimension && !submission.declines[dimension]) submission.declines[dimension] = { reason: "loss", note: r.narrative };
      }
    }
    scores = scoreCheckpoint(VPAF, QUESTIONS, submission);
    const lost = new Set(data.responses.filter((r) => r.carry_status === "lost").map((r) => r.question_id));
    carried = [...carried.filter((e) => !(e.questionId && lost.has(e.questionId))), ...submission.evidence];
    previous = scores;
  }
  return scores;
}

export type ReviewStatusValue = ReviewStatus;
