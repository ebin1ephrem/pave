// When Google Analytics may run on the public site (decision 15, 22 Dec 2026). No Google code and
// no Google address here: the loader is src/site/analytics.ts, imported only once it may run.
//
// It runs only when all of these hold:
// - VITE_GA_MEASUREMENT_ID is set at build time to a real GA4 measurement ID ("G-...");
// - the visitor pressed Accept on the cookie notice (analyticsAllowed in src/site/consent.ts);
// - the page is inside the public site layout (never sign-in, consent, account or signed-in pages).
// Page views are sent only for the indexed public pages below.

/** A GA4 measurement ID. Anything else is ignored, so nothing odd ever reaches a script address. */
const MEASUREMENT_ID = /^G-[A-Z0-9]{4,20}$/;

/** The measurement ID from the build variables, or null when it is empty, missing or malformed. */
export function readMeasurementId(env: Record<string, unknown>): string | null {
  const raw = env.VITE_GA_MEASUREMENT_ID;
  const id = typeof raw === "string" ? raw.trim() : "";
  return MEASUREMENT_ID.test(id) ? id : null;
}

/**
 * The only paths that send a page view: the public pages in the sitemap. Not /privacy-request or
 * /unsubscribe (their links can carry personal data), and never a signed-in page.
 */
export const TRACKED_PATHS: readonly string[] = [
  "/",
  "/product",
  "/framework",
  "/who-its-for",
  "/pricing",
  "/about",
  "/demo",
  "/contact",
  "/faq",
  "/privacy",
  "/terms",
  "/accessibility",
];

/** The path without a trailing slash; "/" stays "/". */
export const normalisePath = (path: string) => (path === "/" ? "/" : path.replace(/\/+$/, "") || "/");

export const isTrackedPath = (path: string) => TRACKED_PATHS.includes(normalisePath(path));

/** Google's own cookies on this site: _ga and _ga_<container>. */
export const hasGaCookies = (cookie: string) => /(?:^|;\s*)_ga(?:_[^=;]*)?=/.test(cookie);

export type AnalyticsStep = "start" | "stop" | "none";

/**
 * What to do now. "start": load (or resume) the loader. "stop": stop sending and remove Google's
 * cookies (consent withdrawn, or refused while cookies from an earlier choice are still there).
 * "none": do nothing, request nothing and store nothing.
 */
export function nextAnalyticsStep({ id, allowed, loaded, hasCookies }: { id: string | null; allowed: boolean; loaded: boolean; hasCookies: boolean }): AnalyticsStep {
  if (!id) return "none";
  if (allowed) return "start";
  return loaded || hasCookies ? "stop" : "none";
}
