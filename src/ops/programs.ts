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

/** The form fields that can carry a message, in the order they appear on screen. */
export const PROGRAM_FIELDS = ["tenantId", "name", "startDate", "endDate", "managers"] as const;
export type ProgramField = (typeof PROGRAM_FIELDS)[number];
export type FieldErrors = Partial<Record<ProgramField, string>>;

/** One message per field that stops the form being sent; empty when it can be sent. */
export function checkProgramForm(f: NewProgramForm): FieldErrors {
  const errors: FieldErrors = {};
  if (!f.tenantId) errors.tenantId = "Choose an organisation";
  if (!f.name.trim()) errors.name = "Enter a program name";
  else if (f.name.trim().length > 200) errors.name = "The program name is too long (200 characters at most)";
  if (!f.startDate) errors.startDate = "Choose a start date";
  if (!f.endDate) errors.endDate = "Choose an end date";
  else if (f.startDate && f.endDate < f.startDate) errors.endDate = "The end date is before the start date";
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

/** "2 sent, 1 skipped, 1 failed." */
export function summariseInvites(rows: InviteRow[]): string {
  if (!rows.length) return "No managers to invite.";
  const count = (s: InviteStatus) => rows.filter((r) => r.status === s).length;
  return (["sent", "skipped", "failed"] as const)
    .filter((s) => count(s) > 0)
    .map((s) => `${count(s)} ${s}`)
    .join(", ") + ".";
}
