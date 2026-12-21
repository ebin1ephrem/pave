// Our own List-Unsubscribe headers.
// - Reminders: a one-click link to the pave function, which turns off reminder emails only. Sent
//   with every provider (ownHeadersFor).
// - Every other email is a service email and carries no List-Unsubscribe header through Resend,
//   the default provider (mailer.ts).
// - The Brevo fallback (EMAIL_PROVIDER=brevo) still gives service emails a mailto to the public
//   inbox, hello@getpave.si (GENERAL_HEADERS). Without it Brevo adds its own, and one press of
//   Gmail's "Unsubscribe" button makes Brevo block every later email to that address, sign-in
//   included.
// Plain TypeScript with no Deno globals, so Vitest can test it.

/** Where the "Unsubscribe" button writes for every email except reminders. */
export const UNSUBSCRIBE_MAILBOX = "hello@getpave.si";
export const MAILTO_UNSUBSCRIBE = `mailto:${UNSUBSCRIBE_MAILBOX}?subject=Unsubscribe`;

/** The query value that marks the one-click header link (never the page link). */
export const ONE_CLICK_ACTION = "unsubscribe_reminders_one_click";

export type MailHeaders = Record<string, string>;

/** For every email that is not a reminder: the mailto only, no one-click header. */
export const GENERAL_HEADERS: Readonly<MailHeaders> = Object.freeze({ "List-Unsubscribe": `<${MAILTO_UNSUBSCRIBE}>` });

/**
 * The one-click link in a reminder's header: the pave function's address with the action and the
 * token as query values (Gmail's one-click POST carries nothing after "#"). Null unless https.
 */
export function oneClickUrl(functionUrl: string, token: string): string | null {
  let url: URL;
  try {
    url = new URL(functionUrl);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || !token) return null;
  url.search = "";
  url.hash = "";
  url.searchParams.set("action", ONE_CLICK_ACTION);
  url.searchParams.set("token", token);
  return url.toString();
}

/**
 * The headers for one email. A reminder with a one-click link gets List-Unsubscribe pointing at it
 * plus List-Unsubscribe-Post (RFC 8058); a reminder without one (no secret, no https address)
 * falls back to the mailto, like every other email.
 */
export function headersFor(template: string, reminderOneClick: string | null): MailHeaders {
  if (template === "reminder" && reminderOneClick?.startsWith("https://")) {
    return { "List-Unsubscribe": `<${reminderOneClick}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" };
  }
  return { ...GENERAL_HEADERS };
}

/**
 * The headers PAVE sets itself on one email: a reminder's (headersFor), and nothing for any other
 * template, so a service email never carries a List-Unsubscribe header through Resend. The Brevo
 * fallback adds the mailto header to emails without headers (mailer.ts).
 */
export function ownHeadersFor(template: string, reminderOneClick: string | null): MailHeaders | undefined {
  return template === "reminder" ? headersFor(template, reminderOneClick) : undefined;
}

const NAME = /^[A-Za-z0-9-]{1,64}$/;
const LINK = /^<(https:\/\/[^\s<>]+|mailto:[^\s<>]+)>$/;

/**
 * True when every header can go out as it is: a plain name, a single-line value under 998
 * characters, and for List-Unsubscribe only https or mailto links in angle brackets.
 */
export function headersAreSafe(h: MailHeaders): boolean {
  return Object.entries(h).every(([name, value]) => {
    if (!NAME.test(name) || typeof value !== "string" || !value || value.length > 998 || /[\r\n\0]/.test(value)) return false;
    if (name.toLowerCase() === "list-unsubscribe") return value.split(/,\s*/).every((part) => LINK.test(part));
    if (name.toLowerCase() === "list-unsubscribe-post") return value === "List-Unsubscribe=One-Click";
    return true;
  });
}
