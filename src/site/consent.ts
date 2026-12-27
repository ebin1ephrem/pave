// Cookie consent on the public site: what is stored, when it expires, and what the notice shows.
// The one non-essential purpose is Google Analytics (src/site/components/site-analytics.tsx). It
// checks `analyticsAllowed()` first and never runs before a choice: with no stored choice (or an
// expired one) it returns false.

export const CONSENT_KEY = "pave.cookie-consent";
/** Raise this when the purposes or the wording change in a way that needs a fresh choice. */
export const CONSENT_VERSION = 2; // 2: Google Analytics named (22 Dec 2026); earlier choices are asked again
/** About six months. After this the stored choice counts as no choice and the notice asks again. */
export const CONSENT_MAX_AGE_DAYS = 183;
/** Window event that reopens the settings panel (the footer's "Cookie settings" link sends it). */
export const OPEN_SETTINGS_EVENT = "pave:cookie-settings";
/** Window event sent after a choice is saved, so analytics can start or stop at once. */
export const CONSENT_CHANGED_EVENT = "pave:cookie-consent-changed";

const DAY_MS = 24 * 60 * 60 * 1000;

export interface Consent {
  version: number;
  /** When the choice was made, ISO 8601. */
  decidedAt: string;
  /** Essential storage is always on and is not stored as a choice. */
  analytics: boolean;
}

type Store = Pick<Storage, "getItem" | "setItem">;

/** The stored choice, or null when there is none, it is unreadable, from another version, or expired. */
export function parseConsent(raw: string | null, now: Date): Consent | null {
  if (!raw) return null;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null; // includes the earlier plain "accepted" / "declined" values: ask again
  }
  if (!value || typeof value !== "object") return null;
  const c = value as Partial<Consent>;
  if (c.version !== CONSENT_VERSION || typeof c.analytics !== "boolean" || typeof c.decidedAt !== "string") return null;
  const decided = Date.parse(c.decidedAt);
  if (Number.isNaN(decided)) return null;
  const age = now.getTime() - decided;
  if (age < -DAY_MS) return null; // dated in the future: not trustworthy
  if (age >= CONSENT_MAX_AGE_DAYS * DAY_MS) return null;
  return { version: c.version, decidedAt: c.decidedAt, analytics: c.analytics };
}

export function readConsent(storage: Store | null, now: Date = new Date()): Consent | null {
  if (!storage) return null;
  try {
    return parseConsent(storage.getItem(CONSENT_KEY), now);
  } catch {
    return null;
  }
}

/** Stores a choice. If storage is blocked the choice still applies to this page view. */
export function saveConsent(storage: Store | null, analytics: boolean, now: Date = new Date()): Consent {
  const consent: Consent = { version: CONSENT_VERSION, decidedAt: now.toISOString(), analytics };
  try {
    storage?.setItem(CONSENT_KEY, JSON.stringify(consent));
  } catch {
    /* storage blocked: nothing is remembered */
  }
  return consent;
}

/** The one gate for anything non-essential. False with no choice, an expired choice, or Reject. */
export function analyticsAllowed(storage: Store | null, now: Date = new Date()): boolean {
  return readConsent(storage, now)?.analytics === true;
}

/** The browser's localStorage, or null where it is blocked. */
export function browserStorage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

// What the notice shows ------------------------------------------------------------------------

export type NoticeView = "closed" | "banner" | "settings";

export interface NoticeState {
  view: NoticeView;
  /** The analytics switch while the settings panel is open; saved only on Save. */
  draftAnalytics: boolean;
  /** Where Cancel or Escape goes from the settings panel. */
  back: "banner" | "closed";
}

export type NoticeAction =
  | { type: "open-settings"; current: boolean }
  | { type: "toggle-analytics" }
  | { type: "cancel" }
  | { type: "decided" };

export function initialNotice(consent: Consent | null): NoticeState {
  return { view: consent ? "closed" : "banner", draftAnalytics: false, back: consent ? "closed" : "banner" };
}

export function noticeReducer(state: NoticeState, action: NoticeAction): NoticeState {
  switch (action.type) {
    case "open-settings":
      // From the banner, Cancel returns to it; from the footer link (banner closed), Cancel closes.
      return { view: "settings", draftAnalytics: action.current, back: state.view === "banner" ? "banner" : state.back };
    case "toggle-analytics":
      return state.view === "settings" ? { ...state, draftAnalytics: !state.draftAnalytics } : state;
    case "cancel":
      return state.view === "settings" ? { ...state, view: state.back } : state;
    case "decided":
      return { view: "closed", draftAnalytics: false, back: "closed" };
  }
}
