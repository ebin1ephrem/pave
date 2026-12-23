// The confirm step of a startup upload, and holding or releasing founder invitations.
// The network calls are passed in, so the order of steps and every outcome can be tested.

import type { EmailResult, FounderInvite, ImportStartupInput, LinkResult } from "./api";
import type { importPayload } from "./startup-import";

/** Founders per link_founders call and invitations per release_invites call (the server's MAX_FOUNDERS_PER_CALL). */
export const BATCH = 50;
/** "Send invites" stops after this many calls, so a fault can never loop forever: 20 × 50 = 1,000 invitations. */
const MAX_RELEASE_CALLS = 20;

export type OutcomeStatus = "held" | "sent" | "skipped" | "failed";

export interface ImportOutcome {
  line: number;
  startupName: string;
  email: string;
  status: OutcomeStatus;
  detail: string;
}

export interface ImportDeps {
  importStartups: (rows: ImportStartupInput[]) => Promise<{ line: number; startupId: string }[]>;
  linkFounders: (hold: boolean, founders: { line: number; startup_id: string; email: string; full_name: string }[]) => Promise<LinkResult[]>;
}

export function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/** How one row came out, from the server's answer for it. */
export function outcomeOf(result: LinkResult | undefined): { status: OutcomeStatus; detail: string } {
  if (!result) return { status: "failed", detail: "No answer for this founder. Use Resend on the startup's card." };
  switch (result.status) {
    case "held":
      return { status: "held", detail: result.detail ?? "Invitation held. Press Send invites when ready." };
    case "sent":
      return { status: "sent", detail: result.detail ?? "Invitation sent." };
    case "skipped":
      return { status: "skipped", detail: result.detail ?? "Not sent." };
    case "queued": // Sending did not finish in this call; the daily email job retries it.
      return { status: "skipped", detail: "Queued but not sent yet; the daily email job will retry it." };
    default:
      return { status: "failed", detail: result.detail ?? "This founder could not be linked." };
  }
}

/**
 * Confirm: creates every startup in one call (all or none), then links founders in batches of 50.
 * With `hold` on, no invitation is sent. A batch that fails marks its own rows failed and the
 * others still go ahead; the startups stay created, and Resend links the founder later.
 */
export async function runImport(rows: ReturnType<typeof importPayload>, hold: boolean, deps: ImportDeps): Promise<ImportOutcome[]> {
  if (!rows.length) return [];
  const created = await deps.importStartups(rows.map(({ line, name, sector, website, founded_year }) => ({ line, name, sector, website, founded_year })));
  const idByLine = new Map(created.map((c) => [c.line, c.startupId]));
  const founders = rows.map((r) => ({ line: r.line, startup_id: idByLine.get(r.line) ?? "", email: r.founder_email, full_name: r.founder_name }));
  const results = new Map<number, LinkResult>();
  const batchErrors = new Map<number, string>();
  for (const batch of chunk(founders, BATCH)) {
    try {
      for (const r of await deps.linkFounders(hold, batch)) results.set(r.line, r);
    } catch (e) {
      const why = e instanceof Error ? e.message : "The founders could not be linked.";
      for (const f of batch) batchErrors.set(f.line, `Startup created, founder not linked: ${why} Use Resend on the startup's card.`);
    }
  }
  return rows.map((r) => {
    const failedBatch = batchErrors.get(r.line);
    const o = failedBatch ? { status: "failed" as const, detail: failedBatch } : outcomeOf(results.get(r.line));
    return { line: r.line, startupName: r.name, email: r.founder_email, ...o };
  });
}

/** "37 held, 2 skipped, 1 failed." */
export function summariseOutcomes(rows: { status: OutcomeStatus }[]): string {
  if (!rows.length) return "Nothing was imported.";
  const order: OutcomeStatus[] = ["sent", "held", "skipped", "failed"];
  return order.map((s) => [s, rows.filter((r) => r.status === s).length] as const).filter(([, n]) => n > 0).map(([s, n]) => `${n} ${s}`).join(", ") + ".";
}

/**
 * "Send invites": calls release until nothing is held, a call releases nothing, or the safety
 * limit is reached. Reports every email as it went; throws only if the first call fails.
 */
export async function releaseAll(
  release: () => Promise<{ emails: EmailResult[]; remaining: number }>,
  onProgress?: (sentSoFar: number, remaining: number) => void,
): Promise<{ emails: EmailResult[]; remaining: number; error: string | null }> {
  const emails: EmailResult[] = [];
  let remaining = 0;
  for (let i = 0; i < MAX_RELEASE_CALLS; i++) {
    try {
      const r = await release();
      emails.push(...r.emails);
      remaining = r.remaining;
      onProgress?.(emails.length, remaining);
      if (!r.emails.length || r.remaining === 0) return { emails, remaining, error: null };
    } catch (e) {
      if (i === 0) throw e;
      return { emails, remaining, error: e instanceof Error ? e.message : "Sending stopped." };
    }
  }
  return { emails, remaining, error: remaining ? "Stopped after the safety limit; press Send invites again." : null };
}

export const INVITE_LABEL: Record<NonNullable<FounderInvite["status"]> | "none", string> = {
  none: "Not invited",
  held: "Held",
  queued: "Queued",
  sent: "Sent",
  skipped: "Skipped",
  failed: "Failed",
};

/** Shown above the startups when the invitation statuses could not be loaded. */
export const INVITES_FAILED = "Invitation status could not be loaded, so it is not shown for the founders below. Check your connection and try again.";

/**
 * The invitation badge for one founder, or null for no badge. When the statuses could not be
 * loaded there is no badge at all: "Not invited" would be a guess, and would invite a second send.
 */
export function inviteBadgeStatus(invite: FounderInvite | undefined, loadFailed: boolean): keyof typeof INVITE_LABEL | null {
  if (loadFailed) return null;
  return invite?.status ?? "none";
}

/** How many founders of the program have an invitation waiting for "Send invites". */
export function heldCount(invites: FounderInvite[]): number {
  return invites.filter((i) => i.status === "held").length;
}

/** Each founder's latest invitation, by startup then user. */
export function invitesByFounder(invites: FounderInvite[]): Map<string, FounderInvite> {
  return new Map(invites.map((i) => [`${i.startupId}:${i.userId}`, i]));
}
