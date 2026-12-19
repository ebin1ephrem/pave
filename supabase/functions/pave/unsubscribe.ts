// The public "unsubscribe_reminders" action of the pave function: the "Stop these reminders" link.
// No sign-in: the link's signed token is the proof. Plain TypeScript, so Vitest can test it.

import { redactEmails } from "../_shared/redact.ts";
import { verifyUnsubscribeToken } from "../_shared/unsubscribe-token.ts";

export const UNSUBSCRIBED =
  "You will no longer get reminder emails. Invitations and other messages about your assessment still arrive.";
export const BAD_LINK = "This link is not valid. Sign in to PAVE to change your email settings.";
export const FAILED = "Something went wrong. Try again.";

export interface UnsubscribeDeps {
  /** UNSUBSCRIBE_SECRET; without it no link verifies. */
  secret: string | null | undefined;
  /** public.unsubscribe_reminders through the service role. */
  unsubscribe: (userId: string) => Promise<{ error: { message: string } | null }>;
  log?: (message: string) => void;
}

/**
 * Turns reminders off for the person the token names. The answer is the same whether or not that
 * account still exists (the database function changes nothing for an unknown id), so the link
 * never tells anyone who has an account. A missing or bad token is refused before the database.
 */
export async function unsubscribeReminders(body: Record<string, unknown>, deps: UnsubscribeDeps): Promise<{ status: number; body: Record<string, unknown> }> {
  const log = deps.log ?? console.error;
  if (!deps.secret?.trim()) log("unsubscribe_reminders: UNSUBSCRIBE_SECRET is not set, so no link can be checked.");
  const userId = await verifyUnsubscribeToken(body.token, deps.secret);
  if (!userId) return { status: 400, body: { error: BAD_LINK } };
  const { error } = await deps.unsubscribe(userId);
  if (error) {
    log(`unsubscribe_reminders failed: ${redactEmails(error.message)}`);
    return { status: 500, body: { error: FAILED } };
  }
  return { status: 200, body: { ok: true, message: UNSUBSCRIBED } };
}
