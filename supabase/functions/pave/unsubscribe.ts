// The public "unsubscribe_reminders" action of the pave function: the "Stop these reminders" link.
// No sign-in: the link's signed token is the proof. Plain TypeScript, so Vitest can test it.

import { redactEmails } from "../_shared/redact.ts";
import { unsubscribeLink, verifyUnsubscribeToken } from "../_shared/unsubscribe-token.ts";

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

// The one-click link in a reminder's List-Unsubscribe header ------------------------------------
// Gmail's button sends POST <link> with the body "List-Unsubscribe=One-Click" and nothing after
// "#", so this link carries the token as a query value. Only this header link does; the page link
// in the email keeps its token after "#".

export const ONE_CLICK_DONE = "Reminder emails are turned off. Invitations and other messages about your assessment still arrive.";
export const ONE_CLICK_BAD = "This link is not valid.";

export interface OneClickDeps extends UnsubscribeDeps {
  /** The site's /unsubscribe page for this token, for a GET (a mail app that opens the link in a browser). */
  page: (token: string) => string | null;
  /** Counts the call for this person; throws when they are over the limit. */
  allow?: (userId: string) => Promise<void>;
}

export interface PlainAnswer {
  status: number;
  body: string;
  headers?: Record<string, string>;
}

/**
 * POST: checks the token exactly as the page action does and turns reminders off; the same plain
 * 200 whether or not the account still exists. GET (or HEAD) never changes anything: it sends the
 * person on to the /unsubscribe page, where they press the button. Any other method: 405.
 */
export async function oneClickUnsubscribe(method: string, url: URL, deps: OneClickDeps): Promise<PlainAnswer> {
  const token = url.searchParams.get("token");
  if (method === "GET" || method === "HEAD") {
    const page = token ? deps.page(token) : null;
    return page ? { status: 303, body: "", headers: { Location: page } } : { status: 400, body: ONE_CLICK_BAD };
  }
  if (method !== "POST") return { status: 405, body: "Use POST.", headers: { Allow: "POST, GET" } };
  const log = deps.log ?? console.error;
  if (!deps.secret?.trim()) log("unsubscribe one-click: UNSUBSCRIBE_SECRET is not set, so no link can be checked.");
  const userId = await verifyUnsubscribeToken(token, deps.secret);
  if (!userId) return { status: 400, body: ONE_CLICK_BAD };
  await deps.allow?.(userId);
  const { error } = await deps.unsubscribe(userId);
  if (error) {
    log(`unsubscribe one-click failed: ${redactEmails(error.message)}`);
    return { status: 500, body: FAILED };
  }
  return { status: 200, body: ONE_CLICK_DONE };
}

/** The page a GET is sent on to: the site's /unsubscribe with the token after "#". */
export const pageFor = (site: string | null) => (token: string) => (site ? unsubscribeLink(site, token) : null);
