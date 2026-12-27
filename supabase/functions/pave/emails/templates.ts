// Every email PAVE sends. One function per template; plain wording, no marketing.

import { EMAIL_FOOTER, emailDate, greetingLine } from "../../_shared/email-format.ts";
import { parseSender } from "../../_shared/mailer.ts";

export type TemplateName =
  | "invitation"
  | "checkpoint_opened"
  | "reminder"
  | "evidence_requested"
  | "checkpoint_reopened";

export interface Rendered {
  subject: string;
  text: string;
  /** The links this template put in the text: the only ones made clickable in the HTML part. */
  links: string[];
}

/** What one template returns: its text and the links it added itself. */
type Made = { subject: string; text: string; links: (string | null | undefined)[] };

type Payload = Record<string, string | null | undefined>;

const CHECKPOINT: Record<string, string> = { benchmark: "Benchmark", midline: "Midline", endline: "Endline" };
const ROLE: Record<string, string> = {
  founder: "a founder",
  manager: "a program manager",
  customer_admin: "an administrator",
};

// `label` overrides the name, e.g. "Evaluation" for a Benchmark-only program.
const cp = (p: Payload) => p.label || (CHECKPOINT[p.checkpoint ?? ""] ?? "assessment");
/** The due date as "26 Dec 2026"; the payload holds it as a calendar date (2026-12-26). */
const dueOn = (p: Payload) => emailDate(p.due_date);
const due = (p: Payload) => (dueOn(p) ? ` It is due on ${dueOn(p)}.` : "");
const footer = EMAIL_FOOTER;

/**
 * Who to write to when EMAIL_FROM is not set, not a plain address, or a no-reply address.
 * Not an address: the public contact address may be written only in src/site/config.ts
 * (src/site/config.test.ts checks this), and this function cannot import from src.
 */
export const CONTACT_FALLBACK = "your program manager";

/** Who "Questions? Write to ..." names: the sender address from EMAIL_FROM when it can take replies. */
export function contactAddress(emailFrom: string | null | undefined): string {
  const from = emailFrom?.trim();
  if (!from) return CONTACT_FALLBACK;
  const { email } = parseSender(from);
  if (!/^[^@\s<>]+@[^@\s<>]+\.[^@\s<>]+$/.test(email)) return CONTACT_FALLBACK;
  if (/^(no-?reply|do-?not-?reply)([+._-]|@)/i.test(email)) return CONTACT_FALLBACK;
  return email;
}

/** EMAIL_FROM as the email function sees it; undefined outside Deno (tests). No new setting. */
function emailFromSetting(): string | undefined {
  try {
    return (globalThis as { Deno?: { env: { get(key: string): string | undefined } } }).Deno?.env.get("EMAIL_FROM");
  } catch {
    return undefined;
  }
}

/**
 * Every email opens with "Hello Asha," when the payload has the person's name, or exactly "Hello,"
 * when it does not (never an email address, "undefined" or a stray space).
 */
const greeting = (p: Payload) => greetingLine(p.name);

/**
 * The sign-in page's address, built from the site address like the other links (" at <site>/sign-in"),
 * or nothing when the site address is missing, so the page is then named in plain text.
 */
const signInAt = (site: string | null | undefined) => (site?.trim() ? ` at ${signInUrl(site)}` : "");
const signInUrl = (site: string | null | undefined) => (site?.trim() ? `${site.trim()}/sign-in` : null);
/** The founder's assessment page, the link most templates end with. */
const assessmentUrl = (p: Payload) => `${p.site}/founder/assessment`;

/** Where to get a new link once the invitation link has expired. */
const expiredLinkLine = (site: string | null | undefined) =>
  `The sign-in link works for 1 hour. If it has expired, open the PAVE sign-in page${signInAt(site)}, ` +
  `enter this email address and press Send sign-in link.`;

const TEMPLATES: Record<TemplateName, (p: Payload) => Made> = {
  invitation: (p) => ({
    subject: `You have been invited to PAVE${p.context ? `: ${p.context}` : ""}`,
    text:
      greeting(p) +
      `${p.inviter ?? "Your program"} has added you to PAVE as ${ROLE[p.role ?? ""] ?? "a member"}` +
      `${p.context ? ` for ${p.context}` : ""}.\n\n` +
      `Open this link to sign in:\n${p.link}\n\n` +
      `After that, sign in any time on the PAVE sign-in page${signInAt(p.site)} with this email address.\n\n` +
      expiredLinkLine(p.site),
    links: [p.link, signInUrl(p.site)],
  }),
  checkpoint_opened: (p) => ({
    subject: `${cp(p)} is open for ${p.startup}`,
    text:
      greeting(p) +
      `The ${cp(p)} assessment for ${p.startup} in ${p.program} is now open.${due(p)}\n\n` +
      `It has six steps and saves as you go, so you can fill it in over several sittings. ` +
      `Have your evidence ready: an answer with proof attached counts for more.\n\n` +
      `Start here: ${assessmentUrl(p)}`,
    links: [assessmentUrl(p)],
  }),
  // `kind` is set by queue_due_reminders: due_in_7, due_in_3 or overdue. Without it (rows queued
  // before 20261220120000) the 3-day wording is used, as before.
  reminder: (p) => {
    if (p.kind === "overdue") {
      return {
        subject: `${cp(p)} for ${p.startup} was due on ${dueOn(p)}`,
        text:
          greeting(p) +
          `The ${cp(p)} assessment for ${p.startup} in ${p.program} was due on ${dueOn(p)} and has not been submitted yet.\n\n` +
          `It is still open, and your answers so far are saved. If you need more time, let your program manager know.\n\n` +
          `Continue here: ${assessmentUrl(p)}`,
        links: [assessmentUrl(p)],
      };
    }
    if (p.kind === "due_in_7") {
      return {
        subject: `Reminder: ${cp(p)} for ${p.startup} is due on ${dueOn(p)}`,
        text:
          greeting(p) +
          `The ${cp(p)} assessment for ${p.startup} in ${p.program} is due on ${dueOn(p)}.\n\n` +
          `It saves as you go, so you can finish it over a few sittings.\n\n` +
          `Continue here: ${assessmentUrl(p)}`,
        links: [assessmentUrl(p)],
      };
    }
    return {
      subject: `${cp(p)} for ${p.startup} is due on ${dueOn(p)}`,
      text:
        greeting(p) +
        `The ${cp(p)} assessment for ${p.startup} in ${p.program} has not been submitted yet.${due(p)}\n\n` +
        `Continue here: ${assessmentUrl(p)}`,
      links: [assessmentUrl(p)],
    };
  },
  evidence_requested: (p) => ({
    subject: `Evidence requested for ${p.startup}`,
    text:
      greeting(p) +
      `Your program manager has asked for evidence for ${p.startup}` +
      `${p.dimension ? ` under ${p.dimension}` : ""}.\n\n` +
      `${p.note ? `Their note: ${p.note}\n\n` : ""}` +
      `Add it here: ${assessmentUrl(p)}`,
    links: [assessmentUrl(p)],
  }),
  checkpoint_reopened: (p) => ({
    subject: `${cp(p)} for ${p.startup} has been reopened`,
    text:
      greeting(p) +
      `Your program manager has reopened the ${cp(p)} assessment for ${p.startup}, so you can change your answers ` +
      `and evidence.${p.note ? `\n\nTheir note: ${p.note}` : ""}\n\n` +
      `Submit it again when you are done: ${assessmentUrl(p)}`,
    links: [assessmentUrl(p)],
  }),
};

/**
 * The footer line of reminder emails only: "Stop these reminders: <link>". The email function puts
 * the signed link in the payload as `unsubscribe` when it sends; without it there is no line.
 * Every other template ignores the field, because only reminders can be turned off.
 */
const stopLine = (template: string, p: Payload) =>
  template === "reminder" && p.unsubscribe?.trim() ? `\n\nStop these reminders: ${p.unsubscribe.trim()}` : "";

/**
 * Renders one email: its own text, then "Questions? Write to ...", then (reminders only) the
 * "Stop these reminders" line, then the PAVE footer.
 * `emailFrom` defaults to the EMAIL_FROM setting of the running function.
 */
export function render(template: string, payload: Payload, emailFrom: string | null | undefined = emailFromSetting()): Rendered | null {
  const make = TEMPLATES[template as TemplateName];
  if (!make) return null;
  const mail = make(payload);
  const stop = stopLine(template, payload);
  return {
    subject: mail.subject,
    text: `${mail.text}\n\nQuestions? Write to ${contactAddress(emailFrom)}.${stop}${footer}`,
    // Only the links the template added; the stop link only when its line is there.
    links: [...mail.links, stop ? payload.unsubscribe?.trim() : null].filter((l): l is string => !!l?.trim()),
  };
}
