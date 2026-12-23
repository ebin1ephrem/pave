import type { DimensionCode } from "../../framework/schema";
import type { CheckpointType, Enrollment, EvidenceRow, ReviewStatusValue } from "@/founder/api";
import { checkFile } from "@/founder/api";
import { safeHref } from "@/lib/safe-href";
import { supabase } from "@/lib/supabase";
import type { DraftAction } from "./plan";

function db() {
  if (!supabase) throw new Error("PAVE is not connected to its database.");
  return supabase;
}
function fail(error: { message: string } | null): void {
  if (error) throw new Error(error.message);
}

// Evidence review ------------------------------------------------------------------------------

/** A manager's verdict on one piece of evidence. Weak and rejected need a short reason. */
export async function reviewEvidence(id: string, status: ReviewStatusValue, note: string): Promise<void> {
  const trimmed = note.trim();
  if ((status === "weak" || status === "rejected") && trimmed.length < 5) {
    throw new Error("Add a short note saying why, so the founder knows what to fix.");
  }
  const { error } = await db().from("evidence").update({ review_status: status, review_note: trimmed || null }).eq("id", id);
  fail(error);
}

// Comments -----------------------------------------------------------------------------------

export interface Comment {
  id: string;
  dimension: DimensionCode;
  checkpoint_type: CheckpointType | null;
  author: string;
  author_name: string;
  author_role: "founder" | "manager";
  body: string;
  created_at: string;
}

export async function listComments(enrollmentId: string): Promise<Comment[]> {
  const { data, error } = await db()
    .from("comments")
    .select("id, dimension, checkpoint_type, author, author_name, author_role, body, created_at")
    .eq("enrollment_id", enrollmentId)
    .order("created_at");
  fail(error);
  return (data ?? []) as Comment[];
}

export async function addComment(enrollmentId: string, dimension: DimensionCode, checkpointType: CheckpointType | null, body: string): Promise<void> {
  const text = body.trim();
  if (!text) throw new Error("Write something first.");
  if (text.length > 4000) throw new Error("Keep it under 4,000 characters.");
  const { error } = await db().from("comments").insert({ enrollment_id: enrollmentId, dimension, checkpoint_type: checkpointType, body: text });
  fail(error);
}

// 90-day plans --------------------------------------------------------------------------------

export interface PlanAction {
  id: string;
  dimension: DimensionCode;
  action: string;
  proof: string;
  owner: string;
  evidence_type: string | null;
  question_id: string | null;
  due_date: string | null;
  position: number;
  status: "open" | "done";
  done_at: string | null;
  proof_url: string | null;
  proof_storage_path: string | null;
  proof_file_name: string | null;
  evidence_id: string | null;
}

export interface Plan {
  id: string;
  checkpoint_id: string;
  success_statement: string;
  target_date: string | null;
  actions: PlanAction[];
}

const ACTION_COLUMNS =
  "id, dimension, action, proof, owner, evidence_type, question_id, due_date, position, status, done_at, proof_url, proof_storage_path, proof_file_name, evidence_id";

/** Plans for the given checkpoints, keyed by checkpoint id. */
export async function loadPlans(checkpointIds: string[]): Promise<Record<string, Plan>> {
  if (checkpointIds.length === 0) return {};
  const { data, error } = await db()
    .from("plans")
    .select(`id, checkpoint_id, success_statement, target_date, plan_actions(${ACTION_COLUMNS})`)
    .in("checkpoint_id", checkpointIds);
  fail(error);
  const rows = (data ?? []) as unknown as (Omit<Plan, "actions"> & { plan_actions: PlanAction[] })[];
  return Object.fromEntries(
    rows.map(({ plan_actions, ...p }) => [p.checkpoint_id, { ...p, actions: [...plan_actions].sort((a, b) => a.position - b.position) }]),
  );
}

export async function createPlan(checkpointId: string, targetDate: string | null, draft: DraftAction[]): Promise<void> {
  const { data, error } = await db().from("plans").insert({ checkpoint_id: checkpointId, target_date: targetDate }).select("id").single();
  fail(error);
  if (draft.length === 0) return;
  const insert = await db()
    .from("plan_actions")
    .insert(
      draft.map((a, i) => ({
        plan_id: data!.id,
        dimension: a.dimension,
        action: a.action,
        proof: a.proof,
        owner: a.owner,
        evidence_type: a.evidenceType,
        question_id: a.questionId,
        position: i,
      })),
    );
  fail(insert.error);
}

export interface ActionEdit {
  id?: string;
  dimension: DimensionCode;
  action: string;
  proof: string;
  owner: string;
  due_date: string | null;
  evidence_type: string | null;
  question_id: string | null;
}

/** Saves the manager's edits: plan fields, changed and new actions, and removals. */
export async function savePlan(
  plan: Plan,
  fields: { success_statement: string; target_date: string | null },
  actions: ActionEdit[],
): Promise<void> {
  for (const a of actions) {
    if (!a.action.trim() || !a.proof.trim() || !a.owner.trim()) throw new Error("Every action needs what to do, its owner, and the proof that shows it is done.");
  }
  const updatePlan = await db().from("plans").update(fields).eq("id", plan.id);
  fail(updatePlan.error);

  const kept = new Set(actions.filter((a) => a.id).map((a) => a.id!));
  const removed = plan.actions.filter((a) => !kept.has(a.id)).map((a) => a.id);
  if (removed.length) fail((await db().from("plan_actions").delete().in("id", removed)).error);

  for (const [i, a] of actions.entries()) {
    const row = {
      dimension: a.dimension,
      action: a.action.trim(),
      proof: a.proof.trim(),
      owner: a.owner.trim(),
      due_date: a.due_date || null,
      evidence_type: a.evidence_type,
      question_id: a.question_id,
      position: i,
    };
    const res = a.id
      ? await db().from("plan_actions").update(row).eq("id", a.id)
      : await db().from("plan_actions").insert({ ...row, plan_id: plan.id });
    fail(res.error);
  }
}

export async function deletePlan(planId: string): Promise<void> {
  fail((await db().from("plans").delete().eq("id", planId)).error);
}

/**
 * Marks an action done with proof (a link or a file), or reopens it. The database files the
 * proof as evidence on the next checkpoint, so it counts there.
 */
export async function completeAction(
  action: PlanAction,
  enrollment: Pick<Enrollment, "id" | "tenant_id" | "checkpoints">,
  sourceType: CheckpointType,
  proof: { url: string } | { file: File } | null,
): Promise<void> {
  if (!proof) {
    fail((await db().rpc("complete_plan_action", { _action: action.id, _done: false })).error);
    return;
  }
  if ("url" in proof) {
    const url = safeHref(proof.url);
    if (!url) throw new Error("The link must start with http:// or https://.");
    fail((await db().rpc("complete_plan_action", { _action: action.id, _done: true, _url: url })).error);
    return;
  }
  const problem = checkFile(proof.file);
  if (problem) throw new Error(problem);
  // Store the file with the checkpoint it will count towards: the next one if it is still open.
  // `enrollment.checkpoints` holds only the switched-on checkpoints, in order.
  const position = enrollment.checkpoints.findIndex((c) => c.type === sourceType);
  const next = position >= 0 ? enrollment.checkpoints[position + 1] : undefined;
  const home = next && (next.status === "not_started" || next.status === "in_progress") ? next : enrollment.checkpoints.find((c) => c.type === sourceType)!;
  const safe = proof.file.name.replace(/[^A-Za-z0-9._-]+/g, "_").slice(-80);
  const path = `${enrollment.tenant_id}/${enrollment.id}/${home.id}/plan-${crypto.randomUUID()}-${safe}`;
  fail((await db().storage.from("evidence").upload(path, proof.file, { contentType: proof.file.type })).error);
  const { error } = await db().rpc("complete_plan_action", { _action: action.id, _done: true, _storage_path: path, _file_name: proof.file.name });
  if (error) {
    await db().storage.from("evidence").remove([path]);
    fail(error);
  }
}

/** A short-lived link to the proof attached to a completed action. Only ever an http(s) link. */
export async function actionProofHref(action: PlanAction): Promise<string | null> {
  if (action.proof_url) return safeHref(action.proof_url);
  if (!action.proof_storage_path) return null;
  const { data } = await db().storage.from("evidence").createSignedUrl(action.proof_storage_path, 300);
  return safeHref(data?.signedUrl);
}

export type { EvidenceRow };
