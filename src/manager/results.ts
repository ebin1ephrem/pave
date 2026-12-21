import type { DimensionCode } from "../../framework/schema";
import { enabledCheckpoints, type Checkpoint, type CheckpointData, type CheckpointSetup, type EvidenceRow, type ResponseRow } from "@/founder/api";
import { supabase } from "@/lib/supabase";
import { assertWindowOpen, emailAfterSave, pave, type EmailResult } from "@/ops/api";
import { MIN_JUSTIFICATION } from "@/scoring/engine";
import { computeEnrollment, type EnrollmentComputation, type StoredOverride, type StoredScore } from "./compute";

function db() {
  if (!supabase) throw new Error("PAVE is not connected to its database.");
  return supabase;
}
function fail(error: { message: string } | null): void {
  if (error) throw new Error(error.message);
}

const PAGE = 1000;
const CHUNK = 80;

/** Reads every row of a query, a page at a time (the API returns at most 1000 rows per call). */
async function fetchAll<T>(build: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await build(from, from + PAGE - 1);
    fail(error);
    out.push(...(data ?? []));
    if (!data || data.length < PAGE) return out;
  }
}

/** Runs a query for a long id list in chunks, so the request address stays short. */
async function byIds<T>(ids: string[], run: (chunk: string[]) => Promise<T[]>): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; i < ids.length; i += CHUNK) out.push(...(await run(ids.slice(i, i + CHUNK))));
  return out;
}

export interface StartupResult extends EnrollmentComputation {
  enrollmentId: string;
  startupId: string;
  name: string;
  sector: string | null;
  programId: string;
  programName: string;
  /** Which checkpoints the program runs; switched-off ones are left out of `checkpoints`. */
  checkpointSetup: CheckpointSetup;
  tenantId: string;
  tenantName: string | null;
  enrollmentStatus: string;
}

export interface Results {
  startups: StartupResult[];
  /** Names of people who wrote overrides, where the viewer may see them. */
  authors: Map<string, string>;
  /** Number of new system scores saved by this load. */
  saved: number;
}

type Filter = { programId: string } | { enrollmentId: string } | { all: true };

interface EnrollmentRow {
  id: string;
  tenant_id: string;
  program_id: string;
  status: string;
  startups: { id: string; name: string; sector: string | null } | null;
  programs: { name: string; checkpoint_setup: CheckpointSetup; tenants: { name: string } | null } | null;
  checkpoints: Checkpoint[];
}

/**
 * Loads and scores every enrollment matching the filter. With `persist`, system scores that differ
 * from the latest stored ones are saved (append-only), so overrides can point at them.
 */
export async function loadResults(filter: Filter, persist: boolean): Promise<Results> {
  const enrollments = await fetchAll<EnrollmentRow>((from, to) => {
    let q = db()
      .from("enrollments")
      .select("id, tenant_id, program_id, status, startups(id, name, sector), programs(name, checkpoint_setup, tenants(name)), checkpoints(id, type, status, submitted_at)")
      .order("id")
      .range(from, to);
    if ("programId" in filter) q = q.eq("program_id", filter.programId);
    if ("enrollmentId" in filter) q = q.eq("id", filter.enrollmentId);
    return q as unknown as PromiseLike<{ data: EnrollmentRow[] | null; error: { message: string } | null }>;
  });

  // Switched-off checkpoints keep their data but are not shown, scored or saved.
  for (const e of enrollments) {
    const on = enabledCheckpoints(e.programs?.checkpoint_setup ?? "full");
    e.checkpoints = e.checkpoints.filter((c) => on.includes(c.type));
  }

  const checkpointIds = enrollments.flatMap((e) => e.checkpoints.map((c) => c.id));
  const started = enrollments.flatMap((e) => e.checkpoints.filter((c) => c.status !== "not_started").map((c) => c.id));
  const submitted = enrollments.flatMap((e) => e.checkpoints.filter((c) => c.status === "submitted" || c.status === "reviewed").map((c) => c.id));

  const [responses, evidence, scores, overrides] = await Promise.all([
    byIds(started, (ids) =>
      fetchAll<ResponseRow & { checkpoint_id: string }>((f, t) =>
        db().from("responses").select("checkpoint_id, question_id, option_id, narrative, carry_status, entered_by_manager").in("checkpoint_id", ids).order("id").range(f, t),
      ),
    ),
    byIds(checkpointIds, (ids) =>
      fetchAll<EvidenceRow>((f, t) =>
        db()
          .from("evidence")
          .select("id, checkpoint_id, kind, url, storage_path, file_name, evidence_type, dimension, question_id, review_status, review_note")
          .in("checkpoint_id", ids)
          .order("created_at")
          .range(f, t),
      ),
    ),
    byIds(submitted, (ids) =>
      fetchAll<StoredScore>((f, t) =>
        db()
          .from("scores")
          .select("id, checkpoint_id, dimension, system_stage, confidence, rationale, anchor_stage, framework_version, computed_at")
          .in("checkpoint_id", ids)
          .order("computed_at")
          .range(f, t),
      ),
    ),
    byIds(submitted, (ids) =>
      fetchAll<StoredOverride>((f, t) =>
        db()
          .from("overrides")
          .select("id, score_id, checkpoint_id, dimension, manager_stage, justification, author, created_at")
          .in("checkpoint_id", ids)
          .order("created_at")
          .range(f, t),
      ),
    ),
  ]);

  const dataFor = (checkpointId: string): CheckpointData => ({
    responses: responses.filter((r) => r.checkpoint_id === checkpointId),
    evidence: evidence.filter((e) => e.checkpoint_id === checkpointId),
  });

  const startups: StartupResult[] = enrollments
    .filter((e) => e.startups)
    .map((e) => {
      const computed = computeEnrollment({
        checkpoints: e.checkpoints,
        data: Object.fromEntries(e.checkpoints.map((c) => [c.id, dataFor(c.id)])),
        scores: scores.filter((s) => e.checkpoints.some((c) => c.id === s.checkpoint_id)),
        overrides: overrides.filter((o) => e.checkpoints.some((c) => c.id === o.checkpoint_id)),
      });
      return {
        ...computed,
        enrollmentId: e.id,
        startupId: e.startups!.id,
        name: e.startups!.name,
        sector: e.startups!.sector,
        programId: e.program_id,
        programName: e.programs?.name ?? "",
        checkpointSetup: e.programs?.checkpoint_setup ?? "full",
        tenantId: e.tenant_id,
        tenantName: e.programs?.tenants?.name ?? null,
        enrollmentStatus: e.status,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));

  // Save new system scores and link each result to its stored row. The database function adds a
  // row only when it differs from the latest one, and makes concurrent callers take turns.
  let saved = 0;
  const pending = startups.flatMap((s) => s.toInsert);
  if (persist && pending.length > 0) {
    const before = new Set(scores.map((s) => s.id));
    for (let i = 0; i < pending.length; i += 300) {
      const { data, error } = await db().rpc("record_scores", { _rows: pending.slice(i, i + 300) });
      fail(error);
      for (const row of (data ?? []) as { id: string; checkpoint_id: string; dimension: DimensionCode }[]) {
        if (!before.has(row.id)) saved++;
        for (const s of startups) {
          for (const r of Object.values(s.checkpoints)) {
            if (r?.checkpoint.id === row.checkpoint_id && r.dims) r.dims[row.dimension].scoreId = row.id;
          }
        }
      }
    }
    for (const s of startups) s.toInsert = [];
  }

  const authorIds = [...new Set(overrides.map((o) => o.author))];
  const authors = new Map<string, string>();
  if (authorIds.length) {
    const { data } = await db().from("profiles").select("id, full_name, email").in("id", authorIds);
    for (const p of data ?? []) authors.set(p.id, p.full_name || p.email || "");
  }
  return { startups, authors, saved };
}

/** Records a manager override next to the system score. The system score itself never changes. */
export async function addOverride(input: {
  scoreId: string;
  checkpointId: string;
  dimension: DimensionCode;
  managerStage: number;
  justification: string;
}): Promise<void> {
  if (input.justification.trim().length < MIN_JUSTIFICATION) {
    throw new Error(`The justification must be at least ${MIN_JUSTIFICATION} characters.`);
  }
  const { error } = await db().from("overrides").insert({
    score_id: input.scoreId,
    checkpoint_id: input.checkpointId,
    dimension: input.dimension,
    manager_stage: input.managerStage,
    justification: input.justification.trim(),
  });
  fail(error);
}

export async function markReviewed(checkpointId: string): Promise<void> {
  const { error } = await db().from("checkpoints").update({ status: "reviewed" }).eq("id", checkpointId);
  fail(error);
}

/**
 * Emails the founders asking for evidence. A submitted checkpoint is locked, so with `reopen`
 * it is reopened first; otherwise the founder could not add anything. Reopening is refused
 * (WindowClosed, before anything changes or is sent) while the checkpoint's window is closed.
 */
export async function requestEvidence(input: { checkpointId: string; dimensionName: string; note: string; reopen: boolean }): Promise<EmailResult[]> {
  const body = { checkpoint_id: input.checkpointId, dimension: input.dimensionName, note: input.note };
  if (!input.reopen) return pave("request_evidence", body);
  await assertWindowOpen(input.checkpointId);
  const { error } = await db().rpc("reopen_checkpoint", { _checkpoint: input.checkpointId });
  fail(error);
  // Reopened from here on: an email failure throws EmailsNotSent, so the screen still refreshes.
  return emailAfterSave("Reopened", "request_evidence", body);
}

// Anonymised aggregate --------------------------------------------------------------------

/** Startups with at least one founder who opted in to anonymised research use. */
export async function researchOptIns(): Promise<{ optedIn: Set<string> }> {
  const [members, consents] = await Promise.all([
    fetchAll<{ startup_id: string; user_id: string }>((f, t) => db().from("startup_members").select("startup_id, user_id").order("startup_id").range(f, t)),
    fetchAll<{ user_id: string; research_opt_in: boolean }>((f, t) => db().from("consents").select("user_id, research_opt_in").order("user_id").range(f, t)),
  ]);
  const yes = new Set(consents.filter((c) => c.research_opt_in).map((c) => c.user_id));
  return { optedIn: new Set(members.filter((m) => yes.has(m.user_id)).map((m) => m.startup_id)) };
}
