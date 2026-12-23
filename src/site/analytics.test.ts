import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { hasGaCookies, isTrackedPath, nextAnalyticsStep, readMeasurementId } from "./analytics-gate";
import { GA_SCRIPT_ELEMENT_ID, GA_SCRIPT_HOST, pauseAnalytics, removeGaCookies, startAnalytics, stopAnalytics, trackPage, type GaDocument } from "./analytics";
import { analyticsAllowed, CONSENT_KEY, CONSENT_VERSION, saveConsent } from "./consent";

const ID = "G-TEST1234";
const T0 = new Date("2026-12-23T10:00:00Z");

/** A cookie jar that behaves like document.cookie: set by "name=value; attrs", expired by Max-Age=0. */
function fakeDocument(cookies: Record<string, string> = {}, referrer = "") {
  const jar = new Map(Object.entries(cookies));
  const head: { id: string; src: string; async: boolean; removed: boolean }[] = [];
  const writes: string[] = [];
  const doc = {
    referrer,
    get cookie() {
      return [...jar].map(([k, v]) => `${k}=${v}`).join("; ");
    },
    set cookie(value: string) {
      writes.push(value);
      const [pair] = value.split(";");
      const [name, v] = pair!.split("=");
      if (/max-age=0/i.test(value)) jar.delete(name!.trim());
      else jar.set(name!.trim(), v ?? "");
    },
    head: { appendChild: (el: unknown) => head.push(el as (typeof head)[number]) },
    createElement: () => {
      const el = { id: "", src: "", async: false, removed: false, remove() { el.removed = true; } };
      return el;
    },
    getElementById: (id: string) => head.find((e) => e.id === id && !e.removed) ?? null,
  };
  return { doc: doc as unknown as GaDocument, head, jar, writes };
}
const fakeWindow = () => ({}) as Record<string, unknown> & { dataLayer?: IArguments[]; gtag?: (...a: unknown[]) => void };
const calls = (win: ReturnType<typeof fakeWindow>) => (win.dataLayer ?? []).map((a) => [...a]);
const store = () => {
  const data = new Map<string, string>();
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), data };
};

describe("when Google Analytics may run", () => {
  it("needs a real measurement ID: empty, missing or malformed loads nothing", () => {
    expect(readMeasurementId({})).toBeNull();
    expect(readMeasurementId({ VITE_GA_MEASUREMENT_ID: "" })).toBeNull();
    expect(readMeasurementId({ VITE_GA_MEASUREMENT_ID: "   " })).toBeNull();
    expect(readMeasurementId({ VITE_GA_MEASUREMENT_ID: "UA-1234-1" })).toBeNull();
    expect(readMeasurementId({ VITE_GA_MEASUREMENT_ID: "G-AB12\"><script>" })).toBeNull();
    expect(readMeasurementId({ VITE_GA_MEASUREMENT_ID: " G-AB12CD34 " })).toBe("G-AB12CD34");
    for (const allowed of [true, false]) expect(nextAnalyticsStep({ id: null, allowed, loaded: false, hasCookies: true })).toBe("none");
  });

  it("loads nothing before a choice and nothing after Reject; starts after Accept", () => {
    const s = store();
    expect(analyticsAllowed(s, T0)).toBe(false);
    expect(nextAnalyticsStep({ id: ID, allowed: analyticsAllowed(s, T0), loaded: false, hasCookies: false })).toBe("none");
    saveConsent(s, false, T0);
    expect(nextAnalyticsStep({ id: ID, allowed: analyticsAllowed(s, T0), loaded: false, hasCookies: false })).toBe("none");
    saveConsent(s, true, T0);
    expect(nextAnalyticsStep({ id: ID, allowed: analyticsAllowed(s, T0), loaded: false, hasCookies: false })).toBe("start");
  });

  it("asks again anyone who chose before Google Analytics was named", () => {
    expect(CONSENT_VERSION).toBe(2);
    const s = store();
    s.setItem(CONSENT_KEY, JSON.stringify({ version: 1, decidedAt: T0.toISOString(), analytics: true }));
    expect(analyticsAllowed(s, T0)).toBe(false);
  });

  it("stops after a withdrawal, and cleans up cookies left from an earlier visit", () => {
    expect(nextAnalyticsStep({ id: ID, allowed: false, loaded: true, hasCookies: false })).toBe("stop");
    expect(nextAnalyticsStep({ id: ID, allowed: false, loaded: false, hasCookies: true })).toBe("stop");
    expect(hasGaCookies("a=1; _ga=GA1.1.2; _ga_ABC=GS1")).toBe(true);
    expect(hasGaCookies("a=1; my_ga=2; _gat=1")).toBe(false);
  });

  it("sends page views for the public pages only, never sign-in, consent, account or signed-in pages", () => {
    for (const p of ["/", "/product", "/faq/", "/accessibility", "/privacy"]) expect(isTrackedPath(p), p).toBe(true);
    for (const p of ["/sign-in", "/consent", "/account/privacy", "/founder", "/manager/evidence-gaps", "/admin", "/unsubscribe", "/privacy-request"]) {
      expect(isTrackedPath(p), p).toBe(false);
    }
  });

  it("is rendered only inside the public site layout, which no signed-in route uses", () => {
    const app = readFileSync("src/App.tsx", "utf8");
    const site = app.slice(app.indexOf("<Route element={<SiteLayout />}>"), app.indexOf('path="/sign-in"'));
    for (const p of ["/sign-in", "/consent", "/founder", "/manager", "/customer", "/admin", "/account"]) expect(site).not.toContain(`path="${p}`);
  });
});

describe("the loader", () => {
  it("adds one gtag.js script from the Google tag host after Accept, configured privacy-first", () => {
    const win = fakeWindow();
    const { doc, head } = fakeDocument();
    startAnalytics(win, doc, ID);
    startAnalytics(win, doc, ID); // twice: still one script
    expect(head).toHaveLength(1);
    expect(head[0]).toMatchObject({ id: GA_SCRIPT_ELEMENT_ID, async: true, src: `${GA_SCRIPT_HOST}/gtag/js?id=${ID}` });
    const c = calls(win);
    expect(c).toContainEqual(["consent", "default", { ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied", analytics_storage: "granted" }]);
    expect(c).toContainEqual(["config", ID, { send_page_view: false, allow_google_signals: false, allow_ad_personalization_signals: false }]);
    // Configuring sends no event: only trackPage does.
    expect(c.filter((x) => x[0] === "event")).toEqual([]);
  });

  it("sends one page view with the bare address on a public page, and switches sending off elsewhere", () => {
    const win = fakeWindow();
    const { doc } = fakeDocument({}, "https://example.org/search?q=me@example.org");
    startAnalytics(win, doc, ID);
    expect(trackPage(win, doc, ID, "https://getpave.si", "/pricing")).toBe(true);
    expect(calls(win).filter((x) => x[0] === "event")).toEqual([
      ["event", "page_view", { page_location: "https://getpave.si/pricing", page_path: "/pricing", page_referrer: "https://example.org/search" }],
    ]);
    expect(trackPage(win, doc, ID, "https://getpave.si", "/unsubscribe?token=abc")).toBe(false);
    expect(win[`ga-disable-${ID}`]).toBe(true);
    expect(JSON.stringify(calls(win))).not.toContain("token");
    expect(trackPage(win, doc, ID, "https://getpave.si", "/faq")).toBe(true);
    expect(win[`ga-disable-${ID}`]).toBe(false);
    // Only page views, never any other event.
    expect(new Set(calls(win).filter((x) => x[0] === "event").map((x) => x[1]))).toEqual(new Set(["page_view"]));
  });

  it("sends nothing when it was never started (no Accept, or no ID)", () => {
    const win = fakeWindow();
    const { doc, head } = fakeDocument();
    expect(trackPage(win, doc, ID, "https://getpave.si", "/")).toBe(false);
    expect(head).toEqual([]);
    expect(win.dataLayer).toBeUndefined();
  });

  it("switches sending off on leaving the public site", () => {
    const win = fakeWindow();
    const { doc } = fakeDocument();
    startAnalytics(win, doc, ID);
    pauseAnalytics(win, ID);
    expect(win[`ga-disable-${ID}`]).toBe(true);
  });

  it("withdrawal stops sending, removes the script and deletes _ga and _ga_* only", () => {
    const win = fakeWindow();
    const { doc, head, jar, writes } = fakeDocument({ _ga: "GA1.1.1", _ga_TEST1234: "GS1.1", "pave.session": "x", _gat: "1" });
    startAnalytics(win, doc, ID);
    stopAnalytics(win, doc, ID, "www.getpave.si");
    expect(win[`ga-disable-${ID}`]).toBe(true);
    expect(calls(win)).toContainEqual(["consent", "update", { analytics_storage: "denied" }]);
    expect(head[0]!.removed).toBe(true);
    expect([...jar.keys()].sort()).toEqual(["_gat", "pave.session"]);
    expect(writes).toContain("_ga=; Max-Age=0; path=/; domain=.getpave.si");
    expect(writes).toContain("_ga=; Max-Age=0; path=/; domain=.www.getpave.si");
    expect(trackPage(win, doc, ID, "https://getpave.si", "/")).toBe(false);
  });

  it("can start again after a new Accept", () => {
    const win = fakeWindow();
    const { doc, head } = fakeDocument();
    startAnalytics(win, doc, ID);
    stopAnalytics(win, doc, ID, "getpave.si");
    startAnalytics(win, doc, ID);
    expect(win[`ga-disable-${ID}`]).toBe(false);
    expect(head.filter((e) => !e.removed)).toHaveLength(1);
    expect(calls(win)).toContainEqual(["consent", "update", { analytics_storage: "granted" }]);
  });

  it("removeGaCookies leaves other cookies alone", () => {
    const { doc, jar } = fakeDocument({ a: "1", _ga_X: "2" });
    expect(removeGaCookies(doc, "getpave.si")).toEqual(["_ga_X"]);
    expect([...jar.keys()]).toEqual(["a"]);
  });
});
