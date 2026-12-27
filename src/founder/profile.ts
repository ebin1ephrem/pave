// The founder's landing page: their startup, its program, its founders and what to do next.
// Data calls at the bottom; the rules above them are plain functions so they can be tested.
import { checkEmail } from "../../supabase/functions/_shared/email-check";
import { founderLimitError, isSharedMailbox, SHARED_MAILBOX_WARNING } from "../../supabase/functions/_shared/founders";
import { supabase } from "@/lib/supabase";
import { checkpointLabel, type Checkpoint, type CheckpointType, type Enrollment } from "./api";
import { paveCall, type EmailResult } from "@/ops/api";

export interface FounderStartup {
  id: string;
  name: string;
  sector: string | null;
  website: string | null;
  founded_year: number | null;
  /** Programs this startup is enrolled in. */
  programIds: string[];
}

export interface Founder {
  full_name: string;
  email: string;
  status: "invited" | "joined";
  added_at: string;
}

/** The startup to show: the one enrolled in the selected program, else the first. Null when there is none. */
export function pickStartup(startups: FounderStartup[], programId: string | null): FounderStartup | null {
  if (startups.length === 0) return null;
  return (programId ? startups.find((s) => s.programIds.includes(programId)) : undefined) ?? startups[0] ?? null;
}

export type NextStep =
  | { kind: "no_enrollment" }
  | { kind: "go"; type: CheckpointType; name: string; label: string }
  | { kind: "not_open"; type: CheckpointType; name: string }
  | { kind: "done" };

const finished = (c: Checkpoint) => c.status === "submitted" || c.status === "reviewed";

/**
 * The one thing to do next. Checkpoints are taken in order (Benchmark first): the first one not
 * yet submitted is the one to start or continue, if its window is open. `name` is what the
 * program calls it ("Evaluation" in a single-checkpoint program).
 */
export function nextStep(enrollment: Enrollment | null): NextStep {
  if (!enrollment) return { kind: "no_enrollment" };
  const next = enrollment.checkpoints.find((c) => !finished(c));
  if (!next) return { kind: "done" };
  const name = checkpointLabel(next.type, enrollment.setup);
  if (enrollment.windows[next.type]?.is_open !== true) return { kind: "not_open", type: next.type, name };
  return { kind: "go", type: next.type, name, label: `${next.status === "in_progress" ? "Continue" : "Start"} ${name}` };
}

/**
 * The checkpoint cards: the program's switched-on checkpoints, named as the program names them,
 * with "Checkpoint n of m" only when there is more than one.
 */
export function checkpointCards(enrollment: Enrollment): { checkpoint: Checkpoint; name: string; position: string | null }[] {
  const shown = enrollment.checkpoints;
  return shown.map((c, i) => ({
    checkpoint: c,
    name: checkpointLabel(c.type, enrollment.setup),
    position: shown.length > 1 ? `Checkpoint ${i + 1} of ${shown.length}` : null,
  }));
}

/** What each checkpoint card says about itself. */
export function checkpointStatusLabel(c: Checkpoint, isOpen: boolean): string {
  if (c.status === "reviewed") return "Reviewed";
  if (c.status === "submitted") return "Submitted";
  if (!isOpen) return c.status === "in_progress" ? "Closed for now" : "Not open yet";
  return c.status === "in_progress" ? "In progress" : "Open, not started";
}

/** "https://x.io" -> "x.io", for display. */
export function displayWebsite(url: string | null): string | null {
  if (!url) return null;
  return url.replace(/^https?:\/\//i, "").replace(/\/$/, "");
}

export interface CofounderInput {
  name: string;
  email: string;
}

export type CofounderCheck =
  | { ok: true; email: string; shared: boolean }
  | { ok: false; errors: Partial<Record<keyof CofounderInput, string>> };

/**
 * Checks the co-founder form the same way the server will. `shared` asks the page to get a
 * deliberate confirmation before sending.
 */
export function checkCofounder(input: CofounderInput, existingEmails: string[]): CofounderCheck {
  const errors: Partial<Record<keyof CofounderInput, string>> = {};
  if (!input.name.trim()) errors.name = "Enter their name.";
  const checked = checkEmail(input.email);
  if (!checked.ok) errors.email = checked.error;
  else if (existingEmails.some((e) => e.toLowerCase() === checked.email)) errors.email = "This person is already a founder of this startup.";
  else {
    const full = founderLimitError(existingEmails.length);
    if (full) errors.email = full;
  }
  if (Object.keys(errors).length || !checked.ok) return { ok: false, errors };
  return { ok: true, email: checked.email, shared: isSharedMailbox(checked.email) };
}

export { SHARED_MAILBOX_WARNING };

/**
 * For a signed-in account with no startup and no other role. The contact address is passed in
 * from SITE.contactEmail; nothing here names an address of its own.
 */
export function noAccessMessage(signedInAs: string, contactEmail: string | null): string {
  const ask = contactEmail
    ? `Ask your program manager to add you again, or email us at ${contactEmail}.`
    : "Ask your program manager to add you again.";
  return `${signedInAs} is signed in but is no longer linked to a startup or a program. ${ask}`;
}

// Data -----------------------------------------------------------------------

function db() {
  if (!supabase) throw new Error("PAVE is not connected to its database.");
  return supabase;
}

/** The startups the signed-in founder belongs to. Access rules return only their own. */
export async function loadMyStartups(): Promise<FounderStartup[]> {
  const { data: auth } = await db().auth.getUser();
  if (!auth.user) return [];
  const { data, error } = await db()
    .from("startup_members")
    .select("startups(id, name, sector, website, founded_year, enrollments(program_id))")
    .eq("user_id", auth.user.id);
  if (error) throw new Error(error.message);
  type Row = { startups: (Omit<FounderStartup, "programIds"> & { enrollments: { program_id: string }[] }) | null };
  return ((data ?? []) as unknown as Row[])
    .map((r) => r.startups)
    .filter((s): s is NonNullable<Row["startups"]> => !!s)
    .map(({ enrollments, ...s }) => ({ ...s, programIds: (enrollments ?? []).map((e) => e.program_id) }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export async function listFounders(startupId: string): Promise<Founder[]> {
  const { data, error } = await db().rpc("startup_founders", { _startup: startupId });
  if (error) throw new Error(error.message);
  return (data ?? []) as Founder[];
}

/** Adds a co-founder and sends their invitation. confirmShared must be true for a shared mailbox. */
export async function addCofounder(startupId: string, input: CofounderInput, confirmShared: boolean): Promise<EmailResult[]> {
  const r = await paveCall<{ emails?: EmailResult[] }>("add_cofounder", {
    startup_id: startupId,
    full_name: input.name.trim(),
    email: input.email.trim(),
    confirm_shared: confirmShared,
  });
  return r.emails ?? [];
}
