// The public-site enquiry pipeline, without Deno or database code so every branch can be tested.
// index.ts supplies the database, hashing and email through LeadDeps.

import { type DemoErrors, type DemoRequest, HONEYPOT_FIELD, MAX_LENGTH, validateDemoRequest } from "../_shared/demo-validation.ts";
import { checkEmail } from "../_shared/email-check.ts";
import { type Hit, type Rule } from "../_shared/ratelimit.ts";
import { tokenFrom, type TurnstileReason, type TurnstileVerdict } from "../_shared/turnstile.ts";

export const LEAD_KINDS = ["demo", "sample", "footer", "contact"] as const;
export type LeadKind = (typeof LEAD_KINDS)[number];

/** Version of the consent wording the form shows. Change it whenever the consent text or Privacy Policy changes. */
export const CONSENT_VERSION = "site-consent-1";

export { HONEYPOT_FIELD };

export const LEAD_PER_IP: Rule = { name: "lead:ip", limit: 5, windowSeconds: 3600 };
export const LEAD_PER_EMAIL: Rule = { name: "lead:email", limit: 3, windowSeconds: 86400 };
export const DUPLICATE_WINDOW_MS = 24 * 60 * 60 * 1000;

/** What the visitor's browser gets back. Every accepted, ignored or duplicate request looks the same. */
export const GENERIC_SUCCESS = { ok: true } as const;
export const TOO_MANY = { error: "Too many requests. Please try again later." } as const;
/**
 * The one answer for every refusal that is not about the visitor's own input: a missing, invalid or
 * expired bot check, a missing server setting, or an origin that is not allowed. It says nothing
 * about which of them happened.
 */
export const REFUSED = { error: "This form could not be sent. Please refresh the page and try again." } as const;
export const REFUSED_STATUS = 403;

/**
 * Daily cost guard: emails the lead function may send per UTC day (staff notifications and visitor
 * confirmations together), counted in the rate-limit table. LEAD_DAILY_EMAIL_CAP overrides the default.
 */
export const DEFAULT_DAILY_EMAIL_CAP = 100;
export const LEAD_EMAILS_PER_DAY = { name: "lead:emails-day", windowSeconds: 86400 } as const;

/** Status of a stored lead. queued_no_email: stored while the daily email cap was reached, so no email went out. */
export type LeadStatus = "new" | "queued_no_email";

const UTM_KEYS = ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content"] as const;

export interface LeadInput {
  kind: LeadKind | null;
  request: DemoRequest;
  honeypot: string;
  language: string | null;
  utm: Record<string, string>;
}

export interface LeadRow {
  kind: LeadKind;
  full_name: string | null;
  work_email: string;
  organisation: string | null;
  role: string | null;
  org_type: string | null;
  country: string | null;
  volume: string | null;
  message: string | null;
  language: string | null;
  utm: Record<string, string>;
  consent_version: string;
  consent_at: string;
  ip_hash: string;
  status: LeadStatus;
}

export type Outcome = "stored" | "unverified" | "honeypot" | "invalid" | "ip_limited" | "email_limited" | "duplicate";

export interface LeadDeps {
  /** Checks the Turnstile token with Cloudflare. Runs before anything is counted, stored or sent. */
  verify(token: string): Promise<TurnstileVerdict>;
  /** Counts one hit in a bucket (public.rate_limit_hit). */
  hit: Hit;
  /** Salted hash of the email, so the address never appears in a bucket key. */
  hashEmail(email: string): Promise<string>;
  /** True if a lead with this email and kind was stored at or after `since`. */
  hasRecent(email: string, kind: LeadKind, since: Date): Promise<boolean>;
  /** Stores the row and returns its id. */
  insert(row: LeadRow): Promise<string>;
  /**
   * Counts the emails this lead would send against the daily cap. False when the cap is reached
   * (or cannot be checked): the lead is still stored, as queued_no_email, and no email is sent.
   */
  reserveEmails(row: LeadRow): Promise<boolean>;
}

export interface LeadResult {
  status: number;
  body: Record<string, unknown>;
  outcome: Outcome;
  /** Set only when a row was stored: what the caller should notify about, and whether email may go out. */
  stored?: { id: string; row: LeadRow; sendEmails: boolean };
  /** Set only for "unverified": why the bot check refused, for the log. */
  refusal?: TurnstileReason;
}

const str = (v: unknown) => (typeof v === "string" ? v : "");

/** Reads the posted JSON without trusting any of it. */
export function parseLead(body: unknown): LeadInput {
  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const kind = (LEAD_KINDS as readonly string[]).includes(str(b.kind)) ? (b.kind as LeadKind) : null;
  const lang = str(b.language).trim();
  const utmIn = b.utm && typeof b.utm === "object" && !Array.isArray(b.utm) ? (b.utm as Record<string, unknown>) : {};
  const utm: Record<string, string> = {};
  for (const k of UTM_KEYS) {
    const v = str(utmIn[k]).trim().slice(0, 200);
    if (v) utm[k] = v;
  }
  return {
    kind,
    request: {
      fullName: str(b.fullName),
      workEmail: str(b.workEmail),
      organisation: str(b.organisation),
      role: str(b.role),
      orgType: str(b.orgType),
      country: str(b.country),
      volume: str(b.volume),
      message: str(b.message),
      consent: b.consent === true,
    },
    honeypot: str(b[HONEYPOT_FIELD]),
    language: /^[A-Za-z]{2,3}(-[A-Za-z0-9]{1,8}){0,4}$/.test(lang) && lang.length <= 35 ? lang : null,
    utm,
  };
}

/**
 * Field errors. A demo request uses the site's own validateDemoRequest; the shorter forms need a
 * valid email and consent (contact and the footer question also need a message). Every kind then gets the server-only
 * email checks: format, disposable domains and common typos.
 */
export function validateLead(input: LeadInput): DemoErrors {
  const r = input.request;
  let e: DemoErrors;
  if (input.kind === "demo") e = validateDemoRequest(r);
  else {
    e = {};
    if (r.fullName.length > MAX_LENGTH.fullName) e.fullName = "Please shorten this.";
    if (r.consent !== true) e.consent = "This field is required.";
    if ((input.kind === "contact" || input.kind === "footer") && !r.message.trim()) e.message = "This field is required.";
    if (r.message.length > MAX_LENGTH.message) e.message = "Please shorten this.";
  }
  if (!e.workEmail) {
    const checked = checkEmail(r.workEmail);
    if (!checked.ok) e.workEmail = checked.error;
  }
  return e;
}

const orNull = (s: string) => s.trim() || null;

export function toRow(input: LeadInput, ipHash: string, now: Date): LeadRow {
  const r = input.request;
  return {
    kind: input.kind!,
    full_name: orNull(r.fullName),
    work_email: r.workEmail.trim().toLowerCase(),
    organisation: orNull(r.organisation),
    role: orNull(r.role),
    org_type: orNull(r.orgType),
    country: orNull(r.country),
    volume: orNull(r.volume),
    message: orNull(r.message),
    language: input.language,
    utm: input.utm,
    consent_version: CONSENT_VERSION,
    consent_at: now.toISOString(),
    ip_hash: ipHash,
    status: "new",
  };
}

/**
 * True when the bot check's token was made by the form this request claims to come from: each
 * form renders Turnstile with its kind as the action ("demo", "footer", ...), so a token from one
 * form cannot be used to send another. A request with an unknown kind is left to validation.
 */
export function actionMatches(verdict: TurnstileVerdict & { ok: true }, body: unknown): boolean {
  const kind = parseLead(body).kind;
  return kind === null || verdict.action === kind;
}

/**
 * Runs one submission through the pipeline, in this order:
 * bot check (Turnstile, including its action) -> count the IP (5 an hour) -> honeypot -> validation -> count the email
 * (3 a day) -> duplicate check (same email and kind within 24 hours) -> daily email cap -> store.
 * The bot check comes first, so a request without a valid token writes nothing at all.
 * A refused bot check (403, REFUSED), an IP over its limit (429) and invalid fields (400) are told
 * apart; everything else gets the same generic success, so the response never says whether an
 * address is already known.
 */
export async function processLead(body: unknown, ipHash: string, deps: LeadDeps, now = new Date()): Promise<LeadResult> {
  const verdict = await deps.verify(tokenFrom(body));
  if (!verdict.ok) return { status: REFUSED_STATUS, body: { ...REFUSED }, outcome: "unverified", refusal: verdict.reason };
  if (!actionMatches(verdict, body)) return { status: REFUSED_STATUS, body: { ...REFUSED }, outcome: "unverified", refusal: "wrong_action" };
  if (!(await deps.hit(`${LEAD_PER_IP.name}:${ipHash}`, LEAD_PER_IP.limit, LEAD_PER_IP.windowSeconds))) {
    return { status: 429, body: { ...TOO_MANY }, outcome: "ip_limited" };
  }
  const input = parseLead(body);
  if (input.honeypot.trim()) return { status: 200, body: { ...GENERIC_SUCCESS }, outcome: "honeypot" };
  if (!input.kind) return { status: 400, body: { errors: { kind: "Unknown request type." } }, outcome: "invalid" };
  const errors = validateLead(input);
  if (Object.keys(errors).length) return { status: 400, body: { errors }, outcome: "invalid" };

  const row = toRow(input, ipHash, now);
  const emailHash = await deps.hashEmail(row.work_email);
  if (!(await deps.hit(`${LEAD_PER_EMAIL.name}:${emailHash}`, LEAD_PER_EMAIL.limit, LEAD_PER_EMAIL.windowSeconds))) {
    return { status: 200, body: { ...GENERIC_SUCCESS }, outcome: "email_limited" };
  }
  if (await deps.hasRecent(row.work_email, row.kind, new Date(now.getTime() - DUPLICATE_WINDOW_MS))) {
    return { status: 200, body: { ...GENERIC_SUCCESS }, outcome: "duplicate" };
  }
  const sendEmails = await deps.reserveEmails(row);
  if (!sendEmails) row.status = "queued_no_email";
  const id = await deps.insert(row);
  return { status: 200, body: { ...GENERIC_SUCCESS }, outcome: "stored", stored: { id, row, sendEmails } };
}

/** LEAD_DAILY_EMAIL_CAP as a whole number of at least 0; anything else gives the default. 0 sends no email. */
export function dailyEmailCap(raw: string | null | undefined): number {
  const t = raw?.trim() ?? "";
  if (!/^\d{1,6}$/.test(t)) return DEFAULT_DAILY_EMAIL_CAP;
  return Number(t);
}

/** How many emails a stored lead sends: the staff notification (when NOTIFY_TO is set) and any confirmation. */
export function emailsFor(row: LeadRow, notifyStaff: boolean): number {
  return (notifyStaff ? 1 : 0) + (visitorConfirmation(row) ? 1 : 0);
}

/**
 * Counts `count` emails against today's cap, one hit each, and says whether all of them fit.
 * When any does not, none are sent, so the day never goes over the cap.
 */
export async function reserveEmails(count: number, cap: number, hit: Hit): Promise<boolean> {
  if (count === 0) return true;
  if (cap < 1) return false;
  for (let i = 0; i < count; i++) {
    if (!(await hit(LEAD_EMAILS_PER_DAY.name, cap, LEAD_EMAILS_PER_DAY.windowSeconds))) return false;
  }
  return true;
}

// Emails ----------------------------------------------------------------------------------

const KIND_LABEL: Record<LeadKind, string> = {
  demo: "Demo request",
  sample: "Sample request",
  footer: "Website question",
  contact: "Contact message",
};
const footer = "\n\nPAVE, the Venture Progression Assessment tool by Merstra.";

/** The message to the staff address (NOTIFY_TO). Replies go to the visitor. */
export function staffNotification(row: LeadRow): { subject: string; text: string } {
  const line = (label: string, v: string | null) => (v ? `${label}: ${v}\n` : "");
  const utm = Object.entries(row.utm).map(([k, v]) => `${k}=${v}`).join(", ");
  return {
    subject: `${KIND_LABEL[row.kind]}: ${row.organisation ?? row.full_name ?? row.work_email}`,
    text:
      `A new ${KIND_LABEL[row.kind].toLowerCase()} came in through the website.\n\n` +
      line("Name", row.full_name) +
      line("Email", row.work_email) +
      line("Organisation", row.organisation) +
      line("Role", row.role) +
      line("Type of organisation", row.org_type) +
      line("Country", row.country) +
      line("Startups per year", row.volume) +
      line("Language", row.language) +
      line("Campaign", utm || null) +
      (row.message ? `\nMessage:\n${row.message}\n` : "") +
      `\nConsent: ${row.consent_version} at ${row.consent_at}` +
      footer,
  };
}

/** The confirmation to the visitor. Only demo and sample requests get one. */
export function visitorConfirmation(row: LeadRow): { subject: string; text: string } | null {
  if (row.kind !== "demo" && row.kind !== "sample") return null;
  const what = row.kind === "demo" ? "a PAVE demo" : "a sample from PAVE";
  return {
    subject: row.kind === "demo" ? "We have your PAVE demo request" : "We have your PAVE sample request",
    text:
      `Hello${row.full_name ? ` ${row.full_name}` : ""},\n\n` +
      `Thank you for asking for ${what}. Your request has reached the Merstra team, and someone will reply to this address.\n\n` +
      `If you did not make this request, you can ignore this email.` +
      footer,
  };
}
