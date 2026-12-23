// The checks and lookups before a founder invitation, run together to save round trips, but
// answered exactly as if they ran one after another. Plain TypeScript, so Vitest can test it.

import { Refused } from "./refused.ts";

/**
 * Starts every check at once, then answers as `await a() || await b() || ...` would: the first
 * check, in order, that fails throws its error; the first that says yes wins (a later check's
 * error is then ignored, as it would never have run); otherwise false.
 */
export async function anyAllowed(checks: (() => Promise<boolean>)[]): Promise<boolean> {
  const settled = await Promise.allSettled(checks.map((c) => c()));
  for (const r of settled) {
    if (r.status === "rejected") throw r.reason;
    if (r.value) return true;
  }
  return false;
}

export interface FounderInviteDeps {
  /** One database permission check with the caller's own rights (throws a Refused when it fails). */
  can: (fn: string, args?: Record<string, unknown>) => Promise<boolean>;
  /** The site address for email links (throws a Refused when it is not configured). */
  site: () => string;
  checkEmail: (raw: unknown) => { ok: true; email: string } | { ok: false; error: string };
  /** The startup's name and tenant (throws a Refused when it does not exist). */
  startup: (id: string) => Promise<{ name: string; tenant_id: string }>;
  /** The account for an address, or null. Reads only. */
  findUser: (email: string) => Promise<string | null>;
  /** Creates the account. Called only once every check has passed. */
  createUser: (email: string, fullName: string | null) => Promise<string>;
}

/**
 * Before invite_founder: the two permission checks, the startup read and the account lookup all
 * start together. The answers are then checked in the original order, so every refusal, message
 * and status is the same as before: not allowed (403), then the site address, then the email, then
 * the startup. Reads made for a refused call change nothing, and an account is created only after
 * everything else has passed.
 */
export async function prepareFounderInvite(
  input: { startupId: string; email: unknown; fullName: string | null },
  deps: FounderInviteDeps,
): Promise<{ site: string; email: string; startup: { name: string; tenant_id: string }; user: string }> {
  const checked = deps.checkEmail(input.email);
  const [allowed, startup, found] = await Promise.allSettled([
    anyAllowed([() => deps.can("is_merstra_admin"), () => deps.can("manages_startup", { _startup: input.startupId })]),
    deps.startup(input.startupId),
    checked.ok ? deps.findUser(checked.email) : Promise.resolve(null),
  ]);
  if (allowed.status === "rejected") throw allowed.reason;
  if (!allowed.value) throw new Refused("You do not manage this startup.", 403);
  const site = deps.site();
  if (!checked.ok) throw new Refused(checked.error);
  if (startup.status === "rejected") throw startup.reason;
  if (found.status === "rejected") throw found.reason;
  const user = found.value ?? (await deps.createUser(checked.email, input.fullName));
  return { site, email: checked.email, startup: startup.value, user };
}
