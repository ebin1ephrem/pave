import { functionHeaders } from "@/lib/function-region";
import { SUPABASE_URL, supabase } from "@/lib/supabase";
import type { CheckpointSetup, CheckpointStatus, CheckpointType, Window } from "@/founder/api";
import { profilesBlock } from "@/reports/retention";
import { emailUsSentence } from "@/site/config";

function db() {
  if (!supabase) throw new Error("PAVE is not connected to its database.");
  return supabase;
}
function fail(error: { message: string } | null): void {
  if (error) throw new Error(error.message);
}

export interface EmailResult {
  to_email: string;
  status: "queued" | "sent" | "skipped" | "failed";
  detail: string | null;
}

/** Calls the server function and returns its whole answer. Throws its error message on failure. */
export async function paveCall<T>(action: string, body: Record<string, unknown>): Promise<T> {
  const { data: session } = await db().auth.getSession();
  const res = await fetch(`${SUPABASE_URL}/functions/v1/pave`, {
    method: "POST",
    headers: functionHeaders({ "Content-Type": "application/json", Authorization: `Bearer ${session.session?.access_token ?? ""}` }),
    body: JSON.stringify({ action, ...body }),
  });
  const json = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(json.error ?? "That did not work. Try again.");
  return json;
}

/** Calls the server function for actions that create accounts or send email. */
export async function pave(action: string, body: Record<string, unknown>): Promise<EmailResult[]> {
  return (await paveCall<{ emails?: EmailResult[] }>(action, body)).emails ?? [];
}

/**
 * The change itself was saved, but the server could not send its emails. Callers refresh what they
 * show (the change is real) and show the message, which says both: "Opened, but the emails could not
 * be sent: <reason>".
 */
export class EmailsNotSent extends Error {
  readonly reason: string;
  constructor(done: string, reason: string) {
    super(`${done}, but the emails could not be sent: ${reason}`);
    this.name = "EmailsNotSent";
    this.reason = reason;
  }
}

/**
 * Why the email step failed, in words a manager can read. The server answers with sentences written
 * for people; a request that never reached it (fetch throws a TypeError) gets a sentence of our own.
 */
export function plainEmailReason(e: unknown): string {
  if (e instanceof TypeError || !(e instanceof Error) || !e.message.trim()) return "the email service could not be reached. Check your connection and try again.";
  return e.message.trim();
}

/** The email step of an action whose change is already saved: a failure becomes EmailsNotSent. */
export async function emailAfterSave(done: string, action: string, body: Record<string, unknown>): Promise<EmailResult[]> {
  try {
    return await pave(action, body);
  } catch (e) {
    console.error(`PAVE: ${action} saved, but its emails failed`, e);
    throw new EmailsNotSent(done, plainEmailReason(e));
  }
}

/** One sentence describing what happened to the emails of an action. */
export function describeEmails(emails: EmailResult[]): string {
  if (emails.length === 0) return "No one to email.";
  const sent = emails.filter((e) => e.status === "sent").length;
  const skipped = emails.filter((e) => e.status === "skipped").length;
  const failed = emails.filter((e) => e.status === "failed");
  const parts = [];
  if (sent) parts.push(`${sent} email${sent > 1 ? "s" : ""} sent`);
  const skippedRow = emails.find((e) => e.status === "skipped");
  const noProvider = !!skippedRow && !/reserved/i.test(skippedRow.detail ?? "");
  if (skippedRow) parts.push(`${skipped} not sent because ${noProvider ? "no email provider is set up" : "the address is a reserved test address"}`);
  if (failed.length) parts.push(`${failed.length} failed (${failed[0]!.detail ?? "unknown reason"})`);
  // Nobody hears about it by email, so say how they get in anyway and who can fix the email.
  const next = noProvider ? ` They were not emailed. They can sign in at /sign-in with this address. ${emailUsSentence()}`.trimEnd() : "";
  return parts.join("; ") + "." + next;
}

export interface Person {
  id: string;
  name: string;
  email: string | null;
}

async function people(ids: string[]): Promise<Map<string, Person>> {
  if (ids.length === 0) return new Map();
  const { data, error } = await db().from("profiles").select("id, full_name, email").in("id", [...new Set(ids)]);
  fail(error);
  return new Map((data ?? []).map((p) => [p.id, { id: p.id, name: p.full_name || "", email: p.email }]));
}

// Tenants ---------------------------------------------------------------------

export interface Tenant {
  id: string;
  name: string;
  type: string;
  country: string | null;
  admins: Person[];
  programs: number;
}

export async function listTenants(): Promise<Tenant[]> {
  const [tenants, members, programs] = await Promise.all([
    db().from("tenants").select("id, name, type, country").order("name"),
    db().from("tenant_members").select("tenant_id, user_id, role").eq("role", "customer_admin"),
    db().from("programs").select("id, tenant_id"),
  ]);
  fail(tenants.error);
  fail(members.error);
  fail(programs.error);
  const who = await people((members.data ?? []).map((m) => m.user_id));
  return (tenants.data ?? []).map((t) => ({
    ...t,
    admins: (members.data ?? []).filter((m) => m.tenant_id === t.id).map((m) => who.get(m.user_id)).filter((p): p is Person => !!p),
    programs: (programs.data ?? []).filter((p) => p.tenant_id === t.id).length,
  }));
}

export async function createTenant(input: { name: string; type: string; country: string }): Promise<void> {
  const { error } = await db().from("tenants").insert({ name: input.name.trim(), type: input.type, country: input.country.trim() || null });
  fail(error);
}

export const inviteCustomerAdmin = (tenantId: string, email: string, fullName: string) =>
  pave("invite_customer_admin", { tenant_id: tenantId, email, full_name: fullName });

// Programs and managers ----------------------------------------------------------

export interface ProgramRow {
  id: string;
  name: string;
  start_date: string | null;
  end_date: string | null;
  sector_tags: string[];
  status: string;
  managers: Person[];
}

export interface Member extends Person {
  role: "customer_admin" | "manager";
}

export async function listTenantMembers(tenantId: string): Promise<Member[]> {
  const { data, error } = await db().from("tenant_members").select("user_id, role").eq("tenant_id", tenantId);
  fail(error);
  const who = await people((data ?? []).map((m) => m.user_id));
  return (data ?? []).map((m) => ({ ...(who.get(m.user_id) ?? { id: m.user_id, name: "", email: null }), role: m.role }));
}

export async function listPrograms(tenantId: string): Promise<ProgramRow[]> {
  const { data, error } = await db()
    .from("programs")
    .select("id, name, start_date, end_date, sector_tags, status, program_managers(user_id)")
    .eq("tenant_id", tenantId)
    .order("created_at", { ascending: false });
  fail(error);
  const rows = (data ?? []) as unknown as (Omit<ProgramRow, "managers"> & { program_managers: { user_id: string }[] })[];
  const who = await people(rows.flatMap((p) => p.program_managers.map((m) => m.user_id)));
  return rows.map(({ program_managers, ...p }) => ({
    ...p,
    managers: program_managers.map((m) => who.get(m.user_id)).filter((x): x is Person => !!x),
  }));
}

/**
 * Creates a program and returns its id with the dates as the database stored them, so the caller
 * can confirm they are the ones entered. Only the super admin may (see the programs_insert policy).
 */
export async function createProgram(
  tenantId: string,
  input: { name: string; start_date: string; end_date: string; sector_tags: string[] },
): Promise<{ id: string; start_date: string | null; end_date: string | null }> {
  const { data, error } = await db()
    .from("programs")
    .insert({
      tenant_id: tenantId,
      name: input.name.trim(),
      start_date: input.start_date || null,
      end_date: input.end_date || null,
      sector_tags: input.sector_tags,
      status: "active",
    })
    .select("id, start_date, end_date")
    .single();
  fail(error);
  return data as { id: string; start_date: string | null; end_date: string | null };
}

// Changing a program --------------------------------------------------------------

export type ProgramStatus = "draft" | "active" | "completed" | "archived";
/** The values of the program_status type, in the order they are offered. */
export const PROGRAM_STATUSES: ProgramStatus[] = ["draft", "active", "completed", "archived"];
export const statusLabel = (s: string) => (s ? s[0]!.toUpperCase() + s.slice(1) : s);

/**
 * Merstra admin only: changes a program's status or organisation through admin_update_program,
 * which checks the caller itself. The server's own message is shown when it refuses (for example
 * moving a program that has startups enrolled).
 */
export async function adminUpdateProgram(programId: string, changes: { status?: ProgramStatus; tenant_id?: string }): Promise<void> {
  const { error } = await db().rpc("admin_update_program", { _program: programId, _changes: changes });
  fail(error);
}

/**
 * Merstra admin only (programs_delete policy): deletes a program and, through the database, its
 * enrollments, answers, evidence and scores. Refused by the server while stored profiles exist.
 */
export async function deleteProgram(programId: string): Promise<void> {
  const { data, error } = await db().from("programs").delete().eq("id", programId).select("id");
  fail(error);
  if (!data?.length) throw new Error("The program was not deleted. Only a Merstra admin can delete a program.");
}

/**
 * The customer admin's (and the program's managers') edit: name, dates and sector tags only, the
 * columns they may update (programs_update policy and the column grant).
 */
export async function updateProgramDetails(
  programId: string,
  input: { name: string; start_date: string; end_date: string; sector_tags: string[] },
): Promise<void> {
  const { data, error } = await db()
    .from("programs")
    .update({ name: input.name.trim(), start_date: input.start_date, end_date: input.end_date, sector_tags: input.sector_tags })
    .eq("id", programId)
    .select("id");
  fail(error);
  if (!data?.length) throw new Error("Not saved. You cannot change this program.");
}

export async function assignManager(programId: string, userId: string): Promise<void> {
  const { error } = await db().from("program_managers").upsert({ program_id: programId, user_id: userId });
  fail(error);
}

export async function unassignManager(programId: string, userId: string): Promise<void> {
  const { error } = await db().from("program_managers").delete().eq("program_id", programId).eq("user_id", userId);
  fail(error);
}

export const inviteManager = (tenantId: string, email: string, fullName: string, programId?: string) =>
  pave("invite_manager", { tenant_id: tenantId, email, full_name: fullName, program_id: programId ?? "" });

// Startups ---------------------------------------------------------------------

export interface StartupRow {
  enrollmentId: string;
  startupId: string;
  name: string;
  sector: string | null;
  founders: Person[];
  checkpoints: { id: string; type: CheckpointType; status: CheckpointStatus }[];
}

export async function listStartups(programId: string): Promise<StartupRow[]> {
  const { data, error } = await db()
    .from("enrollments")
    .select("id, startups(id, name, sector, startup_members(user_id)), checkpoints(id, type, status)")
    .eq("program_id", programId);
  fail(error);
  const rows = (data ?? []) as unknown as {
    id: string;
    startups: { id: string; name: string; sector: string | null; startup_members: { user_id: string }[] };
    checkpoints: StartupRow["checkpoints"];
  }[];
  const who = await people(rows.flatMap((r) => r.startups.startup_members.map((m) => m.user_id)));
  return rows
    .map((r) => ({
      enrollmentId: r.id,
      startupId: r.startups.id,
      name: r.startups.name,
      sector: r.startups.sector,
      founders: r.startups.startup_members.map((m) => who.get(m.user_id)).filter((x): x is Person => !!x),
      checkpoints: r.checkpoints,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export async function addStartup(programId: string, name: string, sector: string): Promise<string> {
  const { data, error } = await db().rpc("add_startup_to_program", { _program: programId, _name: name.trim(), _sector: sector.trim() || null });
  fail(error);
  return data as string;
}

export const inviteFounder = (startupId: string, email: string, fullName: string) =>
  pave("invite_founder", { startup_id: startupId, email, full_name: fullName });

// Bulk upload (see src/ops/startup-import.ts and src/ops/founder-invites.ts) ----------

export interface ImportStartupInput {
  line: number;
  name: string;
  sector: string | null;
  website: string | null;
  founded_year: number | null;
}

/** Creates the startups of an upload and enrolls them in the program in one transaction: all or none. */
export async function importStartups(programId: string, rows: ImportStartupInput[]): Promise<{ line: number; startupId: string }[]> {
  const { data, error } = await db().rpc("import_startups", { _program: programId, _rows: rows });
  fail(error);
  return ((data ?? []) as { row_line: number; new_startup_id: string }[]).map((r) => ({ line: r.row_line, startupId: r.new_startup_id }));
}

export interface LinkResult {
  line: number;
  startup_id: string;
  email: string | null;
  status: "held" | "queued" | "sent" | "skipped" | "failed";
  detail: string | null;
}

/** Links founders to their new startups (at most 50 per call) and holds or sends their invitations. */
export async function linkFounders(
  programId: string,
  hold: boolean,
  founders: { line: number; startup_id: string; email: string; full_name: string }[],
): Promise<LinkResult[]> {
  return (await paveCall<{ founders?: LinkResult[] }>("link_founders", { program_id: programId, hold, founders })).founders ?? [];
}

/** Sends up to 50 held invitations of the program; `remaining` is how many are still held. */
export async function releaseInvites(programId: string): Promise<{ emails: EmailResult[]; remaining: number }> {
  const r = await paveCall<{ emails?: EmailResult[]; remaining?: number }>("release_invites", { program_id: programId });
  return { emails: r.emails ?? [], remaining: r.remaining ?? 0 };
}

export interface FounderInvite {
  startupId: string;
  userId: string;
  email: string | null;
  /** Null when the founder was never invited. */
  status: "queued" | "held" | "sent" | "skipped" | "failed" | null;
  detail: string | null;
}

/** The latest invitation of each founder in the program. */
export async function listProgramInvites(programId: string): Promise<FounderInvite[]> {
  const { data, error } = await db().rpc("program_invites", { _program: programId });
  fail(error);
  return ((data ?? []) as { startup_id: string; user_id: string; email: string | null; status: FounderInvite["status"]; detail: string | null }[]).map((r) => ({
    startupId: r.startup_id,
    userId: r.user_id,
    email: r.email,
    status: r.status,
    detail: r.detail,
  }));
}

/** Shown instead of reopening when founders could not act on it. */
export const WINDOW_CLOSED = "This checkpoint's window is closed. Open the window on the Checkpoints page first, then reopen.";

/** Thrown before anything changes: the checkpoint's window is closed, so a reopen would help nobody. */
export class WindowClosed extends Error {
  constructor() {
    super(WINDOW_CLOSED);
    this.name = "WindowClosed";
  }
}

/**
 * Whether the window for this checkpoint's program and type is open. Founders can change a
 * checkpoint only while it is, so reopening one with the window closed would email them about
 * something they cannot do. A type with no window row has never been opened.
 */
export async function checkpointWindowOpen(checkpointId: string): Promise<boolean> {
  const cp = await db().from("checkpoints").select("type, enrollments(program_id)").eq("id", checkpointId).maybeSingle();
  fail(cp.error);
  const row = cp.data as unknown as { type: CheckpointType; enrollments: { program_id: string } | { program_id: string }[] | null } | null;
  const enrollment = Array.isArray(row?.enrollments) ? row.enrollments[0] : row?.enrollments;
  if (!row || !enrollment) throw new Error("That checkpoint could not be found.");
  const w = await db().from("checkpoint_windows").select("is_open").eq("program_id", enrollment.program_id).eq("type", row.type).maybeSingle();
  fail(w.error);
  return (w.data as { is_open?: boolean } | null)?.is_open === true;
}

/** Throws WindowClosed when the checkpoint's window is closed; nothing has changed at that point. */
export async function assertWindowOpen(checkpointId: string): Promise<void> {
  if (!(await checkpointWindowOpen(checkpointId))) throw new WindowClosed();
}

/** Reopens a submitted checkpoint and emails its founders. Refused (WindowClosed) while its window is closed. */
export async function reopenCheckpoint(checkpointId: string, note: string): Promise<EmailResult[]> {
  await assertWindowOpen(checkpointId);
  const { error } = await db().rpc("reopen_checkpoint", { _checkpoint: checkpointId });
  fail(error);
  // Reopened from here on: an email failure must not read as if nothing happened.
  return emailAfterSave("Reopened", "notify_checkpoint_reopened", { checkpoint_id: checkpointId, note });
}

export async function exportStartup(startupId: string, name: string): Promise<void> {
  const { data, error } = await db().rpc("export_startup", { _startup: startupId });
  fail(error);
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${name.replace(/[^A-Za-z0-9]+/g, "-").toLowerCase()}-pave-export.json`;
  a.click();
  URL.revokeObjectURL(a.href);
}

/**
 * Removes one founder from one startup (public.remove_founder) and returns how many founders are
 * left. Their account, and everything the startup holds, stays. The database refuses the last
 * founder and anyone who is not a manager of the startup's program or its customer admin.
 */
export async function removeFounder(startupId: string, founderId: string): Promise<number> {
  const { data, error } = await db().rpc("remove_founder", { _startup: startupId, _founder: founderId });
  fail(error);
  return Number(data);
}

/**
 * Removes a startup's stored files, then every record of it. Cannot be undone. A startup with stored
 * profiles cannot be deleted (the database refuses); that is checked first, so no evidence file is
 * removed from a startup whose records must stay.
 */
export async function deleteStartup(startupId: string): Promise<void> {
  const enrollments = await db().from("enrollments").select("id").eq("startup_id", startupId);
  fail(enrollments.error);
  const ids = (enrollments.data ?? []).map((e) => e.id as string);
  if (ids.length) {
    const reports = await db().from("reports").select("id", { count: "exact", head: true }).in("enrollment_id", ids);
    fail(reports.error);
    const block = profilesBlock(reports.count ?? 0);
    if (block) throw new Error(block);
  }
  const paths = await db().rpc("startup_file_paths", { _startup: startupId });
  fail(paths.error);
  const list = (paths.data ?? []) as string[];
  if (list.length) {
    const removed = await db().storage.from("evidence").remove(list);
    fail(removed.error);
  }
  const { error } = await db().rpc("delete_startup", { _startup: startupId });
  fail(error);
}

// Checkpoint windows -------------------------------------------------------------

export async function listWindows(programId: string): Promise<Partial<Record<CheckpointType, Window>>> {
  const { data, error } = await db().from("checkpoint_windows").select("type, is_open, due_date").eq("program_id", programId);
  fail(error);
  return Object.fromEntries((data ?? []).map((w) => [w.type, { is_open: w.is_open, due_date: w.due_date }]));
}

/** Changes which checkpoints the program runs. Switched-off checkpoints are closed and hidden, not deleted. */
export async function setCheckpointSetup(programId: string, setup: CheckpointSetup): Promise<void> {
  const { error } = await db().rpc("set_checkpoint_setup", { _program: programId, _setup: setup });
  fail(error);
}

/**
 * Saves a window. Opening one emails every founder in the program. If the window was saved but the
 * emails failed, this throws EmailsNotSent: the window is open all the same.
 */
export async function saveWindow(programId: string, type: CheckpointType, next: Window, wasOpen: boolean): Promise<EmailResult[] | null> {
  const { error } = await db()
    .from("checkpoint_windows")
    .upsert({ program_id: programId, type, is_open: next.is_open, due_date: next.due_date || null });
  fail(error);
  if (next.is_open && !wasOpen) return emailAfterSave("Opened", "notify_checkpoint_opened", { program_id: programId, type });
  return null;
}

// Download records (see public.log_export) -------------------------------------

export type ExportKind = "cohort_csv" | "delta_csv" | "gaps_csv" | "report_download";

export const EXPORT_NOT_RECORDED = "This download could not be recorded, so it did not start. Try again.";

/** Records a download in the audit log. The download should start only if this succeeds. */
export async function logExport(kind: ExportKind, id: string): Promise<void> {
  const { error } = await db().rpc("log_export", { _kind: kind, _id: id });
  if (error) throw new Error(EXPORT_NOT_RECORDED);
}

/** Records the download, then starts it. Rejects with EXPORT_NOT_RECORDED and starts nothing if recording fails. */
export async function recordedDownload(kind: ExportKind, id: string, download: () => void): Promise<void> {
  await logExport(kind, id);
  download();
}
