// Server-side check of a Cloudflare Turnstile token. Plain TypeScript with no Deno globals, so
// Vitest can test it with a mocked fetch. The token and the secret are never logged or returned.

export const SITEVERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
/** Cloudflare's documented maximum token length. Anything longer is refused without a call. */
export const MAX_TOKEN_LENGTH = 2048;
const TIMEOUT_MS = 8000;

/**
 * Why a token was refused, for the function's log only; the visitor always gets the same answer.
 * not_configured: TURNSTILE_SECRET_KEY is missing (fail closed).
 * unavailable: Cloudflare could not be reached or answered badly (fail closed).
 */
export type TurnstileReason = "missing" | "invalid" | "expired" | "not_configured" | "unavailable" | "wrong_action";
/**
 * `action` is the action name the widget was rendered with, as Cloudflare reports it, so the caller
 * can check that a token from one form is not used for another. Absent when Cloudflare sends none.
 */
export type TurnstileVerdict = { ok: true; action?: string } | { ok: false; reason: TurnstileReason; codes?: string[] };

export type Verify = (token: string, ip: string | null) => Promise<TurnstileVerdict>;

type Fetch = (url: string, init: RequestInit) => Promise<Response>;

/**
 * Returns a checker bound to the secret. With no secret it refuses every token without calling
 * Cloudflare. The caller's IP is sent as remoteip when it is known.
 */
export function turnstileVerifier(secret: string | null | undefined, fetchFn: Fetch = fetch): Verify {
  const key = secret?.trim() ?? "";
  return async (token, ip) => {
    if (!key) return { ok: false, reason: "not_configured" };
    const t = token.trim();
    if (!t) return { ok: false, reason: "missing" };
    if (t.length > MAX_TOKEN_LENGTH) return { ok: false, reason: "invalid" };

    const form = new URLSearchParams({ secret: key, response: t });
    if (ip && ip !== "unknown") form.set("remoteip", ip);

    let data: { success?: unknown; "error-codes"?: unknown; action?: unknown };
    try {
      const res = await fetchFn(SITEVERIFY_URL, { method: "POST", body: form, signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (!res.ok) return { ok: false, reason: "unavailable", codes: [`http-${res.status}`] };
      data = (await res.json()) as typeof data;
    } catch {
      return { ok: false, reason: "unavailable" };
    }

    if (data.success === true) return typeof data.action === "string" ? { ok: true, action: data.action } : { ok: true };
    const codes = Array.isArray(data["error-codes"]) ? data["error-codes"].filter((c): c is string => typeof c === "string") : [];
    if (codes.includes("timeout-or-duplicate")) return { ok: false, reason: "expired", codes };
    if (codes.includes("missing-input-secret") || codes.includes("invalid-input-secret")) {
      return { ok: false, reason: "not_configured", codes };
    }
    return { ok: false, reason: "invalid", codes };
  };
}

/** The token field the site sends with every public form. */
export const TOKEN_FIELD = "turnstileToken";

/** Reads the token from the posted JSON without trusting it. */
export function tokenFrom(body: unknown): string {
  const v = body && typeof body === "object" ? (body as Record<string, unknown>)[TOKEN_FIELD] : undefined;
  return typeof v === "string" ? v : "";
}
