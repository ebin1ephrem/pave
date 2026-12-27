import { readSupabaseEnv } from "@/lib/config";
import { functionHeaders } from "@/lib/function-region";
import { SITE } from "./config";

// The form's validation lives with the server code so the "lead" function runs exactly the same
// checks. It has no imports and no environment access, so the browser can use it too.
export {
  type DemoErrors,
  type DemoRequest,
  HONEYPOT_FIELD,
  ORG_TYPES,
  PHONE_INVALID,
  PHONE_MAX,
  validateDemoRequest,
  validPhone,
  VOLUMES,
} from "../../supabase/functions/_shared/demo-validation";
import { type DemoErrors, type DemoRequest, HONEYPOT_FIELD } from "../../supabase/functions/_shared/demo-validation";
import { TOKEN_FIELD } from "../../supabase/functions/_shared/turnstile";

/** Helper text under the demo form's optional phone field. */
export const PHONE_HINT = "Only if you prefer a call or WhatsApp. Email is enough. We keep it for 12 months.";

const UTM_KEYS = ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content"] as const;

/** The public "lead" server function, on the project named by VITE_SUPABASE_URL. */
export function leadEndpoint(env: Record<string, unknown> = import.meta.env): string {
  return `${readSupabaseEnv(env).url}/functions/v1/lead`;
}

/** The host the form posts to, shown in the development banner. */
export function leadHost(env: Record<string, unknown> = import.meta.env): string {
  return new URL(readSupabaseEnv(env).url).host;
}

/** utm_* values from a query string, e.g. window.location.search. */
export function utmFrom(search: string): Record<string, string> {
  const params = new URLSearchParams(search);
  const out: Record<string, string> = {};
  for (const k of UTM_KEYS) {
    const v = params.get(k)?.trim();
    if (v) out[k] = v.slice(0, 200);
  }
  return out;
}

export interface SubmitExtras {
  /** Value of the hidden honeypot field; empty for people. */
  honeypot: string;
  language: string | null;
  utm: Record<string, string>;
  /** Token from the Turnstile check; empty when no site key is set (the server then refuses). */
  turnstileToken: string;
}

export type SubmitResult<E = DemoErrors> = { ok: true } | { ok: false; errors?: E };

type Fetch = (input: string, init: RequestInit) => Promise<Response>;

/**
 * The lead function's request kinds that the site sends. Each form renders Turnstile with its kind
 * as the action, and the server refuses a token whose action does not match the kind.
 */
export type SiteLeadKind = "demo" | "footer" | "sample" | "privacy_request";

/**
 * Posts one form to the lead function. ok is true on a 2xx answer. A 400 carries the server's
 * field errors so the form can show them; anything else is a plain failure.
 */
export async function submitLead<E = DemoErrors>(
  kind: SiteLeadKind,
  fields: Partial<DemoRequest> | Record<string, string>,
  extras: SubmitExtras,
  fetchFn: Fetch = fetch,
): Promise<SubmitResult<E>> {
  try {
    const res = await fetchFn(leadEndpoint(), {
      method: "POST",
      headers: functionHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({
        kind,
        ...fields,
        [HONEYPOT_FIELD]: extras.honeypot,
        language: extras.language,
        utm: extras.utm,
        [TOKEN_FIELD]: extras.turnstileToken,
      }),
    });
    if (res.ok) return { ok: true };
    if (res.status === 400) {
      const data = (await res.json().catch(() => ({}))) as { errors?: E };
      return data.errors && Object.keys(data.errors as object).length ? { ok: false, errors: data.errors } : { ok: false };
    }
    return { ok: false };
  } catch {
    return { ok: false };
  }
}

/** The demo form: a "demo" lead with every field of the request. */
export function submitDemoRequest(r: DemoRequest, extras: SubmitExtras, fetchFn: Fetch = fetch): Promise<SubmitResult> {
  return submitLead("demo", r, extras, fetchFn);
}

// The footer's "Ask a question" form ---------------------------------------------------------------

export interface FooterQuestion {
  fullName: string;
  workEmail: string;
  message: string;
  consent: boolean;
}

export type FooterQuestionErrors = Partial<Record<keyof FooterQuestion, string>>;

/** Longest question accepted in the footer form. The server allows up to 5000; a footer question is short. */
export const FOOTER_MESSAGE_MAX = 2000;

const FOOTER_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Field errors for the footer form, in form order, with the demo form's wording. */
export function validateFooterQuestion(q: FooterQuestion): FooterQuestionErrors {
  const e: FooterQuestionErrors = {};
  if (!FOOTER_EMAIL.test(q.workEmail.trim()) || q.workEmail.length > 254) e.workEmail = "Please enter your email.";
  if (q.fullName.length > 200) e.fullName = "Please shorten this.";
  if (!q.message.trim()) e.message = "This field is required.";
  else if (q.message.length > FOOTER_MESSAGE_MAX) e.message = "Please shorten this.";
  if (q.consent !== true) e.consent = "This field is required.";
  return e;
}

/** The footer form: a "footer" lead with email, optional name, the question and consent. */
export function submitFooterQuestion(q: FooterQuestion, extras: SubmitExtras, fetchFn: Fetch = fetch): Promise<SubmitResult> {
  return submitLead("footer", { fullName: q.fullName, workEmail: q.workEmail, message: q.message, consent: q.consent }, extras, fetchFn);
}

/**
 * What to tell a visitor when sending fails. The address comes from SITE.contactEmail; while that
 * is not set, the message asks them to try again instead of pointing at a missing address.
 */
export function failureMessage(contactEmail: string | null = SITE.contactEmail): { text: string; email: string | null } {
  return contactEmail
    ? { text: "Something went wrong and your request was not sent. Please try again, or email us at", email: contactEmail }
    : { text: "Something went wrong and your request was not sent. Please try again in a few minutes.", email: null };
}
