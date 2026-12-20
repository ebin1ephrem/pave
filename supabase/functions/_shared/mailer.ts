// One email adapter for every server function. Provider order: Brevo's transactional API when
// BREVO_API_KEY is set, otherwise Resend when RESEND_API_KEY is set, otherwise nothing is sent.
// The sender is always EMAIL_FROM. Recipients are passed in; staff notifications use NOTIFY_TO,
// which is a separate setting and never falls back to EMAIL_FROM.
// Plain TypeScript with no Deno globals: the caller passes the settings and fetch.

import { GENERAL_HEADERS, headersAreSafe, type MailHeaders } from "./mail-headers.ts";
import { redactEmails } from "./redact.ts";

export interface MailSettings {
  BREVO_API_KEY?: string;
  RESEND_API_KEY?: string;
  EMAIL_FROM?: string;
}

export interface Mail {
  to: string;
  subject: string;
  text: string;
  replyTo?: string;
  /**
   * Extra headers, e.g. a reminder's one-click List-Unsubscribe. When left out, every email still
   * gets our mailto List-Unsubscribe (GENERAL_HEADERS), so the provider never adds its own.
   */
  headers?: MailHeaders;
}

export type Provider = "brevo" | "resend";

export interface MailResult {
  status: "sent" | "skipped" | "failed";
  detail: string;
  provider: Provider | null;
}

export const NO_PROVIDER = "No email provider is configured, so this message was not sent";
export const NO_SENDER = "EMAIL_FROM is not set, so this message was not sent";

type Fetch = (input: string, init: RequestInit) => Promise<Response>;

/** Which provider will be used, or null when no API key is set. */
export function providerOf(s: MailSettings): Provider | null {
  if (s.BREVO_API_KEY?.trim()) return "brevo";
  if (s.RESEND_API_KEY?.trim()) return "resend";
  return null;
}

/** Splits "Name <address>" or a bare address. */
export function parseSender(from: string): { name?: string; email: string } {
  const m = from.trim().match(/^(.*?)\s*<([^<>\s]+@[^<>\s]+)>$/);
  if (m) return m[1] ? { name: m[1].replace(/^"|"$/g, ""), email: m[2]! } : { email: m[2]! };
  return { email: from.trim() };
}

export const HEADERS_DROPPED = "Email sent without our List-Unsubscribe header";

/**
 * Sends one plain-text email. Never throws: failures come back as status "failed" with a redacted
 * detail. Our List-Unsubscribe header goes with every email (the mail's own headers, else the
 * mailto one). It never stops an email: headers that are not valid are left off, and when the
 * provider refuses the headers the email is sent again once without them. Both are logged
 * through `warn`, without any address.
 */
export async function sendMail(
  mail: Mail,
  s: MailSettings,
  fetchFn: Fetch = fetch,
  warn: (message: string) => void = console.warn,
): Promise<MailResult> {
  const provider = providerOf(s);
  if (!provider) return { status: "skipped", detail: NO_PROVIDER, provider: null };
  const from = s.EMAIL_FROM?.trim();
  if (!from) return { status: "skipped", detail: NO_SENDER, provider };

  let headers: MailHeaders | null = { ...(mail.headers ?? GENERAL_HEADERS) };
  if (!headersAreSafe(headers)) {
    warn(`${HEADERS_DROPPED}: the header was not valid.`);
    headers = null;
  }

  const post = (withHeaders: MailHeaders | null) =>
    provider === "brevo"
      ? fetchFn("https://api.brevo.com/v3/smtp/email", {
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
        })
      : fetchFn("https://api.resend.com/emails", {
          method: "POST",
          headers: { Authorization: `Bearer ${s.RESEND_API_KEY!.trim()}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            from,
            to: [mail.to],
            subject: mail.subject,
            text: mail.text,
            ...(mail.replyTo ? { reply_to: mail.replyTo } : {}),
            ...(withHeaders ? { headers: withHeaders } : {}),
          }),
        });

  try {
    let res = await post(headers);
    if (!res.ok && headers && res.status >= 400 && res.status < 500) {
      const why = await res.clone().text().catch(() => "");
      if (/header/i.test(why)) {
        warn(`${HEADERS_DROPPED}: the email provider (${provider}) refused it (${res.status}).`);
        res = await post(null);
      }
    }
    if (!res.ok) {
      const body = redactEmails((await res.text().catch(() => "")).slice(0, 200));
      return { status: "failed", detail: `Email provider (${provider}) answered ${res.status}: ${body}`, provider };
    }
    return { status: "sent", detail: `Sent through the email provider (${provider})`, provider };
  } catch (e) {
    return { status: "failed", detail: `Email provider (${provider}) could not be reached: ${redactEmails(e instanceof Error ? e.message : String(e))}`, provider };
  }
}
