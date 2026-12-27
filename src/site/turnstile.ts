// Cloudflare Turnstile in the browser, without a package: one plain <script> tag from Cloudflare,
// added only when a page renders a form (see components/turnstile-widget.tsx), never at start-up.

/** Explicit rendering, so the widget appears only where the form asks for it. */
export const TURNSTILE_SCRIPT_URL = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
export const TURNSTILE_SCRIPT_ID = "cf-turnstile-script";

export interface TurnstileOptions {
  sitekey: string;
  action?: string;
  size?: "normal" | "flexible" | "compact";
  theme?: "light" | "dark" | "auto";
  callback?: (token: string) => void;
  "expired-callback"?: () => void;
  "error-callback"?: () => void;
  "timeout-callback"?: () => void;
}

export interface TurnstileApi {
  render(container: HTMLElement, options: TurnstileOptions): string | undefined;
  reset(widgetId?: string): void;
  remove(widgetId: string): void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

/**
 * The public site key from VITE_TURNSTILE_SITE_KEY, or null when it is not set. Without a key the
 * widget is not rendered and the script is never loaded.
 */
export function turnstileSiteKey(env: Record<string, unknown> = import.meta.env): string | null {
  const v = env.VITE_TURNSTILE_SITE_KEY;
  return typeof v === "string" && v.trim() ? v.trim() : null;
}

let loading: Promise<TurnstileApi> | null = null;

/** Adds the Turnstile script once and resolves with its API. Later calls share the same load. */
export function loadTurnstile(win: Window = window): Promise<TurnstileApi> {
  if (win.turnstile) return Promise.resolve(win.turnstile);
  if (loading) return loading;
  const doc = win.document;
  loading = new Promise<TurnstileApi>((resolve, reject) => {
    const existing = doc.getElementById(TURNSTILE_SCRIPT_ID) as HTMLScriptElement | null;
    const script = existing ?? doc.createElement("script");
    const done = () => (win.turnstile ? resolve(win.turnstile) : reject(new Error("Turnstile did not load.")));
    script.addEventListener("load", done, { once: true });
    script.addEventListener("error", () => reject(new Error("Turnstile did not load.")), { once: true });
    if (!existing) {
      script.id = TURNSTILE_SCRIPT_ID;
      script.src = TURNSTILE_SCRIPT_URL;
      script.async = true;
      script.defer = true;
      doc.head.appendChild(script);
    }
  });
  // A failed load (offline, blocked) can be tried again on the next render.
  loading.catch(() => {
    loading = null;
    doc.getElementById(TURNSTILE_SCRIPT_ID)?.remove();
  });
  return loading;
}

/** For tests: forget a shared load. */
export function resetTurnstileLoader() {
  loading = null;
}
