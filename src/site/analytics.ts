// The Google Analytics (GA4) loader: the only file allowed to reach Google (src/site/no-tracking.test.ts).
// Imported lazily by src/site/components/site-analytics.tsx, and only after the visitor pressed
// Accept and when VITE_GA_MEASUREMENT_ID is set (src/site/analytics-gate.ts). Privacy first: no
// Google signals, no ad personalisation, no advertising storage, page views only for the public
// pages, page addresses without their query or fragment, and no other event.

import { isTrackedPath, normalisePath } from "./analytics-gate";

/** The script host. The Content-Security-Policy in public/.htaccess allows exactly this. */
export const GA_SCRIPT_HOST = "https://www.googletagmanager.com";
/** Collection hosts (regional, so a subdomain wildcard), allowed in the policy's connect-src and img-src. */
export const GA_COLLECT_HOSTS = ["https://*.google-analytics.com", "https://*.analytics.google.com"] as const;
export const GA_SCRIPT_ELEMENT_ID = "pave-ga";

type Gtag = (...args: unknown[]) => void;
interface GaWindow {
  dataLayer?: unknown[];
  gtag?: Gtag;
  [key: string]: unknown;
}
/** What the loader needs from a document; a real one, or a stand-in in tests. */
export interface GaDocument {
  cookie: string;
  referrer: string;
  head: { appendChild(el: unknown): unknown };
  createElement(tag: "script"): { id: string; async: boolean; src: string; remove(): void };
  getElementById(id: string): { remove(): void } | null;
}

const started = new WeakMap<object, { id: string; stopped: boolean }>();
const disableKey = (id: string) => `ga-disable-${id}`;
/** An address without its query string or fragment, so no token or email in a link reaches Google. */
const bare = (url: string) => url.split(/[?#]/)[0] ?? "";

export const isStarted = (win: object) => started.get(win)?.stopped === false;

/** Loads gtag.js once and configures it. Sends nothing by itself: page views come from trackPage. */
export function startAnalytics(win: GaWindow, doc: GaDocument, id: string): void {
  const state = started.get(win);
  if (state && !state.stopped) return;
  win[disableKey(id)] = false;
  if (!win.gtag) {
    win.dataLayer = win.dataLayer ?? [];
    const layer = win.dataLayer;
    // gtag.js reads the arguments object itself, so this must push `arguments`, not an array.
    win.gtag = function gtag() {
      layer.push(arguments);
    };
  }
  const gtag = win.gtag;
  gtag("consent", "default", { ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied", analytics_storage: "granted" });
  if (state?.stopped) gtag("consent", "update", { analytics_storage: "granted" });
  gtag("js", new Date());
  gtag("config", id, {
    send_page_view: false,
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
  });
  if (!doc.getElementById(GA_SCRIPT_ELEMENT_ID)) {
    const script = doc.createElement("script");
    script.id = GA_SCRIPT_ELEMENT_ID;
    script.async = true;
    script.src = `${GA_SCRIPT_HOST}/gtag/js?id=${encodeURIComponent(id)}`;
    doc.head.appendChild(script);
  }
  started.set(win, { id, stopped: false });
}

/**
 * On every route change inside the public site: sending is switched off on any page that is not
 * tracked (so nothing, not even an automatic event set up in Google's own settings, goes out there),
 * and one page view with the bare address is sent on a tracked page. Returns whether one was sent.
 */
export function trackPage(win: GaWindow, doc: GaDocument, id: string, origin: string, path: string): boolean {
  if (!isStarted(win) || !win.gtag) return false;
  const tracked = isTrackedPath(path);
  win[disableKey(id)] = !tracked;
  if (!tracked) return false;
  const page = normalisePath(bare(path));
  win.gtag("event", "page_view", { page_location: `${origin}${page}`, page_path: page, page_referrer: bare(doc.referrer) });
  return true;
}

/** Leaving the public site (to sign-in or the app): nothing is sent until a public page asks again. */
export function pauseAnalytics(win: GaWindow, id: string): void {
  if (started.has(win)) win[disableKey(id)] = true;
}

/** Consent withdrawn: stop sending, take the script out and remove Google's cookies. */
export function stopAnalytics(win: GaWindow, doc: GaDocument, id: string, hostname: string): void {
  win[disableKey(id)] = true;
  win.gtag?.("consent", "update", { analytics_storage: "denied" });
  doc.getElementById(GA_SCRIPT_ELEMENT_ID)?.remove();
  if (started.has(win)) started.set(win, { id, stopped: true });
  removeGaCookies(doc, hostname);
}

/**
 * Deletes _ga and every _ga_* cookie. Google sets them on the highest domain it can (".getpave.si"),
 * so each is expired for the host itself and for every parent domain, with and without a domain.
 */
export function removeGaCookies(doc: Pick<GaDocument, "cookie">, hostname: string): string[] {
  const names = doc.cookie
    .split(";")
    .map((c) => c.trim().split("=")[0] ?? "")
    .filter((n) => /^_ga(_.+)?$/.test(n));
  const parts = hostname.split(".");
  const domains = parts.map((_, i) => parts.slice(i).join(".")).filter((d) => d.includes(".") || d === "localhost");
  for (const name of names) {
    doc.cookie = `${name}=; Max-Age=0; path=/`;
    for (const d of domains) doc.cookie = `${name}=; Max-Age=0; path=/; domain=.${d}`;
  }
  return names;
}
