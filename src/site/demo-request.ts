import { readSupabaseEnv } from "@/lib/config";
import { SITE } from "./config";

// The form's validation lives with the server code so the "lead" function runs exactly the same
// checks. It has no imports and no environment access, so the browser can use it too.
export {
  type DemoErrors,
  type DemoRequest,
  HONEYPOT_FIELD,
  ORG_TYPES,
  validateDemoRequest,
  VOLUMES,
} from "../../supabase/functions/_shared/demo-validation";
import { type DemoErrors, type DemoRequest, HONEYPOT_FIELD } from "../../supabase/functions/_shared/demo-validation";
import { TOKEN_FIELD } from "../../supabase/functions/_shared/turnstile";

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

export type SubmitResult = { ok: true } | { ok: false; errors?: DemoErrors };

type Fetch = (input: string, init: RequestInit) => Promise<Response>;

/**
 * Posts the request to the lead function. ok is true on a 2xx answer. A 400 carries the server's
 * field errors so the form can show them; anything else is a plain failure.
 */
export async function submitDemoRequest(r: DemoRequest, extras: SubmitExtras, fetchFn: Fetch = fetch): Promise<SubmitResult> {
  try {
    const res = await fetchFn(leadEndpoint(), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: "demo",
        ...r,
        [HONEYPOT_FIELD]: extras.honeypot,
        language: extras.language,
        utm: extras.utm,
        [TOKEN_FIELD]: extras.turnstileToken,
      }),
    });
    if (res.ok) return { ok: true };
    if (res.status === 400) {
      const data = (await res.json().catch(() => ({}))) as { errors?: DemoErrors };
      return data.errors && Object.keys(data.errors).length ? { ok: false, errors: data.errors } : { ok: false };
    }
    return { ok: false };
  } catch {
    return { ok: false };
  }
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
