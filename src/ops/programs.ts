// The super admin's "New program" form: reading its fields and inviting its managers one by one.
// No React and no network here, so every rule can be tested.

import type { EmailResult } from "./api";

/** The pave function allows 20 invitations per signed-in user per hour (supabase/functions/_shared/ratelimit.ts). */
export const MAX_MANAGERS_PER_PROGRAM = 20;

export interface NewProgramForm {
  tenantId: string;
  name: string;
  startDate: string;
  endDate: string;
  tags: string;
  managers: string;
}

export type InviteStatus = "sent" | "skipped" | "failed";

export interface InviteRow {
  email: string;
  status: InviteStatus;
  detail: string;
}

/** Comma-separated tags, trimmed, lower case, without repeats. */
export function parseSectorTags(text: string): string[] {
  return [...new Set(text.split(",").map((t) => t.trim().toLowerCase()).filter(Boolean))];
}

/**
 * Manager addresses separated by commas, semicolons, spaces or new lines, in lower case, without
 * repeats. They are not judged here: the server runs the real checks (format, disposable domains,
 * typos) and each refusal is shown against its address.
 */
export function parseEmailList(text: string): string[] {
  return [...new Set(text.split(/[\s,;]+/).map((e) => e.trim().toLowerCase()).filter(Boolean))];
}

// Dates ------------------------------------------------------------------------
// A date input gives "YYYY-MM-DD" and Postgres stores and returns a `date` the same way. Dates stay
// strings end to end: going through `Date` in local time is how a day or month can shift.

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** Warn, without blocking, past these. */
export const LONG_PROGRAM_MONTHS = 24;
export const OLD_START_MONTHS = 12;

function parts(iso: string): [number, number, number] | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const t = new Date(Date.UTC(y, mo - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d ? [y, mo, d] : null;
}

/** True for a real calendar date written YYYY-MM-DD ("2027-02-30" is not one). */
export function isIsoDate(iso: string): boolean {
  return parts(iso) !== null;
}

/** "2027-06-30" → "30 Jun 2027": the same in every browser language, so day and month cannot be swapped. */
export function formatIsoDate(iso: string | null): string {
  const p = iso ? parts(iso) : null;
  return p ? `${p[2]} ${MONTHS[p[1] - 1]} ${p[0]}` : "—";
}

/** The date `n` months after (or before, if negative) a YYYY-MM-DD date, kept within the month: 31 Jan + 1 → 28/29 Feb. */
export function addMonths(iso: string, n: number): string {
  const p = parts(iso);
  if (!p) throw new Error(`Not a date: ${iso}`);
  const total = p[0] * 12 + (p[1] - 1) + n;
  const y = Math.floor(total / 12), mo = total - y * 12 + 1;
  const last = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  return `${String(y).padStart(4, "0")}-${String(mo).padStart(2, "0")}-${String(Math.min(p[2], last)).padStart(2, "0")}`;
}

/** Today in the browser's own time zone, as YYYY-MM-DD. */
export function todayIso(now = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

/** Checks worth a second look that do not stop the program being created. */
export function programDateWarnings(startDate: string, endDate: string, today: string): string[] {
  const warnings: string[] = [];
  if (!isIsoDate(startDate)) return warnings;
  if (isIsoDate(endDate) && endDate >= startDate && endDate > addMonths(startDate, LONG_PROGRAM_MONTHS)) {
    warnings.push(`This program runs for more than ${LONG_PROGRAM_MONTHS} months (${formatIsoDate(startDate)} to ${formatIsoDate(endDate)}). Check the dates.`);
  }
  if (isIsoDate(today) && startDate < addMonths(today, -OLD_START_MONTHS)) {
    warnings.push(`The start date (${formatIsoDate(startDate)}) is more than ${OLD_START_MONTHS} months ago. Check the year.`);
  }
  return warnings;
}

/**
 * Compares the dates the database kept with the ones entered. Null when they match; otherwise a
 * message naming each date that differs, so a shifted date is never accepted unnoticed.
 */
export function savedDateMismatch(
  entered: { startDate: string; endDate: string },
  saved: { start_date: string | null; end_date: string | null },
): string | null {
  const diffs: string[] = [];
  if ((saved.start_date ?? "") !== entered.startDate) {
    diffs.push(`start date saved as ${formatIsoDate(saved.start_date)}, entered as ${formatIsoDate(entered.startDate)}`);
  }
  if ((saved.end_date ?? "") !== entered.endDate) {
    diffs.push(`end date saved as ${formatIsoDate(saved.end_date)}, entered as ${formatIsoDate(entered.endDate)}`);
  }
  return diffs.length ? `The saved dates do not match what was entered: ${diffs.join("; ")}.` : null;
}

// The form ---------------------------------------------------------------------

/** The form fields that can carry a message, in the order they appear on screen. */
export const PROGRAM_FIELDS = ["tenantId", "name", "startDate", "endDate", "managers"] as const;
export type ProgramField = (typeof PROGRAM_FIELDS)[number];
export type FieldErrors = Partial<Record<ProgramField, string>>;

/** The longest program name accepted, in every program form. */
export const MAX_PROGRAM_NAME = 200;

/** The fields a customer admin may edit on a program: name, dates and sector tags. */
export interface ProgramDetailsForm {
  name: string;
  startDate: string;
  endDate: string;
  tags: string;
}
export type DetailsField = "name" | "startDate" | "endDate";
export type DetailsErrors = Partial<Record<DetailsField, string>>;
export const DETAILS_FIELDS: DetailsField[] = ["name", "startDate", "endDate"];

/** The name and date rules, shared by "New program" and the customer admin's "Edit details". */
export function checkProgramDetails(f: ProgramDetailsForm): DetailsErrors {
  const errors: DetailsErrors = {};
  if (!f.name.trim()) errors.name = "Enter a program name";
  else if (f.name.trim().length > MAX_PROGRAM_NAME) errors.name = `The program name is too long (${MAX_PROGRAM_NAME} characters at most)`;
  if (!f.startDate) errors.startDate = "Choose a start date";
  else if (!isIsoDate(f.startDate)) errors.startDate = "Enter a real start date";
  if (!f.endDate) errors.endDate = "Choose an end date";
  else if (!isIsoDate(f.endDate)) errors.endDate = "Enter a real end date";
  else if (isIsoDate(f.startDate) && f.endDate < f.startDate) {
    errors.endDate = `The end date (${formatIsoDate(f.endDate)}) is before the start date (${formatIsoDate(f.startDate)})`;
  }
  return errors;
}

/** The edit form filled in from a stored program. */
export function detailsFormFrom(p: { name: string; start_date: string | null; end_date: string | null; sector_tags: string[] }): ProgramDetailsForm {
  return { name: p.name, startDate: p.start_date ?? "", endDate: p.end_date ?? "", tags: p.sector_tags.join(", ") };
}

/** One message per field that stops the form being sent; empty when it can be sent. */
export function checkProgramForm(f: NewProgramForm): FieldErrors {
  const errors: FieldErrors = {};
  if (!f.tenantId) errors.tenantId = "Choose an organisation";
  Object.assign(errors, checkProgramDetails(f));
  if (parseEmailList(f.managers).length > MAX_MANAGERS_PER_PROGRAM) {
    errors.managers = `Add at most ${MAX_MANAGERS_PER_PROGRAM} managers at a time`;
  }
  return errors;
}

/** The first field on screen that has a message, so focus can move to it; null when there is none. */
export function firstErrorField(errors: FieldErrors): ProgramField | null {
  return PROGRAM_FIELDS.find((k) => errors[k]) ?? null;
}

/** One line of the status list from what the invite_manager action reported for that address. */
export function inviteRowFrom(email: string, emails: EmailResult[]): InviteRow {
  const r = emails.find((e) => e.to_email.toLowerCase() === email) ?? emails[0];
  if (!r) return { email, status: "failed", detail: "No invitation was recorded." };
  switch (r.status) {
    case "sent":
      return { email, status: "sent", detail: r.detail ?? "Invitation sent." };
    case "skipped":
      return { email, status: "skipped", detail: r.detail ?? "No email provider is set up, so nothing was sent." };
    case "queued":
      return { email, status: "skipped", detail: "Queued but not sent yet; the daily email job will retry it." };
    default:
      return { email, status: "failed", detail: r.detail ?? "The invitation could not be sent." };
  }
}

/**
 * Invites each address in turn (one at a time, so a refusal on one does not stop the others) and
 * returns one row per address. A refused address, for example a typo the server caught, is "failed"
 * with the server's message.
 */
export async function inviteManagers(
  emails: string[],
  invite: (email: string) => Promise<EmailResult[]>,
  onRow?: (row: InviteRow) => void,
): Promise<InviteRow[]> {
  const rows: InviteRow[] = [];
  for (const email of emails) {
    let row: InviteRow;
    try {
      row = inviteRowFrom(email, await invite(email));
    } catch (err) {
      row = { email, status: "failed", detail: err instanceof Error ? err.message : "The invitation could not be sent." };
    }
    rows.push(row);
    onRow?.(row);
  }
  return rows;
}

/**
 * Reads the "Add manager" box on a program card. People who already manage the program are not
 * invited again: they come back as "skipped" rows, which also saves the hourly invitation allowance.
 */
export function planManagerInvites(
  text: string,
  existingEmails: (string | null)[],
): { error: string } | { toInvite: string[]; skipped: InviteRow[] } {
  const emails = parseEmailList(text);
  if (!emails.length) return { error: "Enter at least one email address" };
  if (emails.length > MAX_MANAGERS_PER_PROGRAM) return { error: `Add at most ${MAX_MANAGERS_PER_PROGRAM} managers at a time` };
  const existing = new Set(existingEmails.filter((e): e is string => !!e).map((e) => e.toLowerCase()));
  return {
    toInvite: emails.filter((e) => !existing.has(e)),
    skipped: emails.filter((e) => existing.has(e)).map((email) => ({ email, status: "skipped", detail: "Already a manager of this program." })),
  };
}

/** "2 sent, 1 skipped, 1 failed." */
export function summariseInvites(rows: InviteRow[]): string {
  if (!rows.length) return "No managers to invite.";
  const count = (s: InviteStatus) => rows.filter((r) => r.status === s).length;
  return (["sent", "skipped", "failed"] as const)
    .filter((s) => count(s) > 0)
    .map((s) => `${count(s)} ${s}`)
    .join(", ") + ".";
}
