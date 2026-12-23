// One email adapter for every service email the server functions send (invitations, reminders,
// evidence requests and the other outbox emails, lead staff notifications, visitor confirmations,
// privacy request notifications). Sign-in emails are sent by Supabase Auth itself (its SMTP setting).
//
// Provider: EMAIL_PROVIDER picks it. "resend" is the default; "brevo" keeps the old Brevo
// transactional path working as an instant fallback. Brevo's CRM contact sync for leads is separate
// (lead/crm.ts) and does not go through here.
//
// The sender is always EMAIL_FROM. Recipients are passed in; staff notifications use NOTIFY_TO,
// which is a separate setting and never falls back to EMAIL_FROM.
// Plain TypeScript with no Deno globals: the caller passes the settings and fetch.

import { GENERAL_HEADERS, headersAreSafe, type MailHeaders } from "./mail-headers.ts";
import { redactEmails } from "./redact.ts";

export interface MailSettings {
  /** "resend" (default) or "brevo". Anything else means the default. */
  EMAIL_PROVIDER?: string;
  BREVO_API_KEY?: string;
  RESEND_API_KEY?: string;
  EMAIL_FROM?: string;
}

export interface Mail {
  to: string;
  subject: string;
  text: string;
  /** Where replies go. Left out: Resend uses RESEND_REPLY_TO; Brevo sets none, as before. */
  replyTo?: string;
  /**
   * PAVE's own List-Unsubscribe headers. Only reminders set them (ownHeadersFor in mail-headers.ts):
   * the one-click link that turns off reminder emails. Service emails leave them out, and then
   * - Resend sends no List-Unsubscribe header at all;
   * - the Brevo fallback sends our mailto header (GENERAL_HEADERS), as it always has, because
   *   otherwise Brevo adds its own, whose button blocks every later email to that address.
   */
  headers?: MailHeaders;
  /**
   * The links the template itself put in the text, the only ones made clickable in the HTML part.
   * Anything else that looks like a link (a name, an organisation, a note someone typed) stays
   * plain text. Left out: no links at all.
   */
  links?: readonly string[];
  /**
   * A stable id for this one message, built from the outbox row or the lead id. Sent to Resend as
   * the Idempotency-Key header, so a retry of the same message is never delivered twice.
   */
  idempotencyKey: string;
}

export type Provider = "brevo" | "resend";

export interface MailResult {
  status: "sent" | "skipped" | "failed";
  detail: string;
  provider: Provider | null;
  /** True when the provider was busy, over a limit or down (429 or 5xx, or unreachable). */
  retryable?: boolean;
}

export const DEFAULT_PROVIDER: Provider = "resend";
/** The only domain Resend may send from. */
export const SENDER_DOMAIN = "getpave.si";
/** Replies to service emails sent through Resend go here, unless the email names its own. */
export const RESEND_REPLY_TO = "hello@getpave.si";
export const RESEND_URL = "https://api.resend.com/emails";
export const BREVO_URL = "https://api.brevo.com/v3/smtp/email";

export const NO_PROVIDER = "No email provider is configured, so this message was not sent";
export const NO_SENDER = "EMAIL_FROM is not set, so this message was not sent";
export const BAD_SENDER = `EMAIL_FROM must be an @${SENDER_DOMAIN} address to send through Resend, so this message was not sent`;
/** Resend's error name when the plan's daily sending limit is reached. Waiting a second will not help. */
export const DAILY_QUOTA = "daily_quota_exceeded";

const KEY_NAME: Record<Provider, keyof MailSettings> = { resend: "RESEND_API_KEY", brevo: "BREVO_API_KEY" };

/** The provider EMAIL_PROVIDER asks for: "brevo" only when it says so, otherwise Resend. */
export function chosenProvider(s: MailSettings): Provider {
  return s.EMAIL_PROVIDER?.trim().toLowerCase() === "brevo" ? "brevo" : DEFAULT_PROVIDER;
}

/** The provider that will be used, or null when its API key is not set. */
export function providerOf(s: MailSettings): Provider | null {
  const p = chosenProvider(s);
  return s[KEY_NAME[p]]?.trim() ? p : null;
}

/** Splits "Name <address>" or a bare address. */
export function parseSender(from: string): { name?: string; email: string } {
  const m = from.trim().match(/^(.*?)\s*<([^<>\s]+@[^<>\s]+)>$/);
  if (m) return m[1] ? { name: m[1].replace(/^"|"$/g, ""), email: m[2]! } : { email: m[2]! };
  return { email: from.trim() };
}

/** True when the sender's address is on getpave.si itself (not a look-alike or another domain). */
export function senderAllowed(from: string): boolean {
  const email = parseSender(from).email.toLowerCase();
  return /^[^\s@]+@[^\s@]+$/.test(email) && email.endsWith(`@${SENDER_DOMAIN}`);
}

const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

/**
 * The HTML part, made from the plain text: escaped, paragraphs on blank lines, line breaks kept.
 * Only the links in `links` (the ones the template added, http or https) are made clickable, and
 * only where the whole link appears as one word. Any other text that looks like a link, such as a
 * name or an organisation a visitor typed, stays plain text. The text part stays the source of truth.
 */
export function textToHtml(text: string, links: readonly string[] = []): string {
  const allowed = new Set(links.filter((l) => /^https?:\/\/[^\s<>"]+$/i.test(l)).map(escapeHtml));
  const link = (escaped: string) =>
    escaped.replace(/https?:\/\/[^\s<>"]+?(?=[.,;:!?)]*(\s|$))/g, (url) => (allowed.has(url) ? `<a href="${url}">${url}</a>` : url));
  const paragraphs = text
    .replace(/\r\n/g, "\n")
    .split(/\n{2,}/)
    .map((p) => `<p style="margin:0 0 16px">${link(escapeHtml(p)).replace(/\n/g, "<br>")}</p>`)
    .join("\n");
  return `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#151515">\n${paragraphs}\n</div>`;
}

export const HEADERS_DROPPED = "Email sent without our List-Unsubscribe header";

/** How long to wait before the one retry of a busy or failing Resend call. */
export const RETRY_DELAY_MS = 1000;
export const MAX_RETRY_DELAY_MS = 2000;

const RESEND_ERROR_NAME = /^[a-z_]{1,64}$/;

/** Resend's error name from its JSON answer (for example rate_limit_exceeded), never its message. */
async function resendErrorName(res: Response): Promise<string> {
  const body = (await res.clone().json().catch(() => null)) as { name?: unknown } | null;
  const name = body?.name;
  return typeof name === "string" && RESEND_ERROR_NAME.test(name) ? name : "unknown_error";
}

const isRetryable = (status: number) => status === 429 || status >= 500;

/** The wait before a retry: Resend's Retry-After (seconds) when it gives one, capped. */
function retryDelay(res: Response | null): number {
  const after = Number(res?.headers.get("retry-after"));
  return Number.isFinite(after) && after > 0 ? Math.min(after * 1000, MAX_RETRY_DELAY_MS) : RETRY_DELAY_MS;
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Sends one email. Never throws: failures come back as status "failed". It never stops an email
 * over a header: headers that are not valid are left off, and when the provider refuses the
 * headers the email is sent again once without them. Both are logged through `warn`, without any
 * address.
 *
 * Resend: a 429 or 5xx answer, or no answer at all, is tried once more after a short wait, with the
 * same Idempotency-Key, so Resend delivers it at most once. The daily-limit answer is not tried
 * again. A failure still comes back as "failed", exactly as a Brevo failure did. The detail names
 * only the status and Resend's error name: never the key, the recipient or the email itself.
 */
export async function sendMail(
  mail: Mail,
  s: MailSettings,
  fetchFn: Fetch = fetch,
  warn: (message: string) => void = console.warn,
  sleep: (ms: number) => Promise<void> = wait,
): Promise<MailResult> {
  const chosen = chosenProvider(s);
  const provider = providerOf(s);
  if (!provider) {
    warn(`Email configuration error: EMAIL_PROVIDER is ${chosen} but ${KEY_NAME[chosen]} is not set; nothing was sent.`);
    return { status: "skipped", detail: `${NO_PROVIDER} (${KEY_NAME[chosen]} is not set)`, provider: null };
  }
  const from = s.EMAIL_FROM?.trim();
  if (!from) return { status: "skipped", detail: NO_SENDER, provider };
  return provider === "resend" ? sendResend(mail, s, from, fetchFn, warn, sleep) : sendBrevo(mail, s, from, fetchFn, warn);
}

type Fetch = (input: string, init: RequestInit) => Promise<Response>;

/** The checked headers to send, or null for none (with a warning when some were dropped). */
function checkedHeaders(headers: MailHeaders | undefined, warn: (message: string) => void): MailHeaders | null {
  if (!headers) return null;
  const h = { ...headers };
  if (!headersAreSafe(h)) {
    warn(`${HEADERS_DROPPED}: the header was not valid.`);
    return null;
  }
  return h;
}

/** Sends again without headers when the provider says the headers were the problem. */
async function withHeaderFallback(
  post: (h: MailHeaders | null) => Promise<Response>,
  headers: MailHeaders | null,
  provider: Provider,
  warn: (message: string) => void,
): Promise<Response> {
  const res = await post(headers);
  if (!res.ok && headers && res.status >= 400 && res.status < 500) {
    const why = await res.clone().text().catch(() => "");
    if (/header/i.test(why)) {
      warn(`${HEADERS_DROPPED}: the email provider (${provider}) refused it (${res.status}).`);
      return post(null);
    }
  }
  return res;
}

// Resend (default) ---------------------------------------------------------------------------

async function sendResend(
  mail: Mail,
  s: MailSettings,
  from: string,
  fetchFn: Fetch,
  warn: (message: string) => void,
  sleep: (ms: number) => Promise<void>,
): Promise<MailResult> {
  if (!senderAllowed(from)) {
    warn(`Email configuration error: ${BAD_SENDER}.`);
    return { status: "failed", detail: BAD_SENDER, provider: "resend" };
  }
  // Service emails carry no List-Unsubscribe header here; reminders carry their own one-click link.
  const headers = checkedHeaders(mail.headers, warn);
  const post = (withHeaders: MailHeaders | null) =>
    fetchFn(RESEND_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${s.RESEND_API_KEY!.trim()}`,
        "Content-Type": "application/json",
        "Idempotency-Key": mail.idempotencyKey,
      },
      body: JSON.stringify({
        from,
        to: [mail.to],
        reply_to: mail.replyTo ?? RESEND_REPLY_TO,
        subject: mail.subject,
        html: textToHtml(mail.text, mail.links),
        text: mail.text,
        ...(withHeaders ? { headers: withHeaders } : {}),
      }),
    });

  // No answer at all: null. The exception's message is not kept (it could name the recipient).
  const attempt = async (): Promise<Response | null> => {
    try {
      return await withHeaderFallback(post, headers, "resend", warn);
    } catch {
      return null;
    }
  };

  let res = await attempt();
  if (res === null || (isRetryable(res.status) && (await resendErrorName(res)) !== DAILY_QUOTA)) {
    await sleep(retryDelay(res));
    res = await attempt();
  }

  if (res === null) {
    return { status: "failed", detail: "Email provider (resend) could not be reached (network_error)", provider: "resend", retryable: true };
  }
  if (!res.ok) {
    return {
      status: "failed",
      detail: `Email provider (resend) answered ${res.status} (${await resendErrorName(res)})`,
      provider: "resend",
      retryable: isRetryable(res.status),
    };
  }
  return { status: "sent", detail: "Sent through the email provider (resend)", provider: "resend" };
}

// Brevo (fallback, EMAIL_PROVIDER=brevo): the earlier path, unchanged ---------------------------

async function sendBrevo(mail: Mail, s: MailSettings, from: string, fetchFn: Fetch, warn: (message: string) => void): Promise<MailResult> {
  // Every Brevo email carries our List-Unsubscribe header (the mail's own, else the mailto), so
  // Brevo never adds its own.
  const headers = checkedHeaders(mail.headers ?? GENERAL_HEADERS, warn);
  const post = (withHeaders: MailHeaders | null) =>
    fetchFn(BREVO_URL, {
      method: "POST",
      headers: { "api-key": s.BREVO_API_KEY!.trim(), "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        sender: parseSender(from),
        to: [{ email: mail.to }],
        subject: mail.subject,
        textContent: mail.text,
        ...(mail.replyTo ? { replyTo: { email: mail.replyTo } } : {}),
        ...(withHeaders ? { headers: withHeaders } : {}),
      }),
    });

  try {
    const res = await withHeaderFallback(post, headers, "brevo", warn);
    if (!res.ok) {
      const body = redactEmails((await res.text().catch(() => "")).slice(0, 200));
      return { status: "failed", detail: `Email provider (brevo) answered ${res.status}: ${body}`, provider: "brevo", retryable: isRetryable(res.status) };
    }
    return { status: "sent", detail: "Sent through the email provider (brevo)", provider: "brevo" };
  } catch (e) {
    return { status: "failed", detail: `Email provider (brevo) could not be reached: ${redactEmails(e instanceof Error ? e.message : String(e))}`, provider: "brevo", retryable: true };
  }
}
