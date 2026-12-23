import { describe, expect, it } from "vitest";
import {
  CONSENT_KEY,
  CONSENT_MAX_AGE_DAYS,
  CONSENT_VERSION,
  analyticsAllowed,
  initialNotice,
  noticeReducer,
  parseConsent,
  readConsent,
  saveConsent,
} from "./consent";

const DAY = 24 * 60 * 60 * 1000;
const T0 = new Date("2026-12-16T10:00:00Z");
const later = (days: number) => new Date(T0.getTime() + days * DAY);

function memory(): Storage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (k) => data.get(k) ?? null,
    key: (i) => [...data.keys()][i] ?? null,
    removeItem: (k) => void data.delete(k),
    setItem: (k, v) => void data.set(k, String(v)),
  };
}

const blocked: Pick<Storage, "getItem" | "setItem"> = {
  getItem: () => {
    throw new Error("blocked");
  },
  setItem: () => {
    throw new Error("blocked");
  },
};

describe("stored choice", () => {
  it("is saved with a timestamp and a version", () => {
    const s = memory();
    saveConsent(s, false, T0);
    expect(JSON.parse(s.data.get(CONSENT_KEY)!)).toEqual({ version: CONSENT_VERSION, decidedAt: T0.toISOString(), analytics: false });
  });

  it("expires after 183 days and then counts as no choice", () => {
    expect(CONSENT_MAX_AGE_DAYS).toBe(183);
    const s = memory();
    saveConsent(s, true, T0);
    expect(readConsent(s, later(182))?.analytics).toBe(true);
    expect(readConsent(s, later(183))).toBeNull();
    expect(readConsent(s, later(400))).toBeNull();
    expect(analyticsAllowed(s, later(183))).toBe(false);
    expect(initialNotice(readConsent(s, later(183))).view).toBe("banner");
  });

  it("counts an older version, the earlier plain values, a bad date or a future date as no choice", () => {
    const at = T0.toISOString();
    expect(parseConsent(JSON.stringify({ version: CONSENT_VERSION + 1, decidedAt: at, analytics: true }), T0)).toBeNull();
    expect(parseConsent(JSON.stringify({ version: 0, decidedAt: at, analytics: true }), T0)).toBeNull();
    expect(parseConsent("accepted", T0)).toBeNull();
    expect(parseConsent("declined", T0)).toBeNull();
    expect(parseConsent(JSON.stringify({ version: CONSENT_VERSION, decidedAt: "soon", analytics: true }), T0)).toBeNull();
    expect(parseConsent(JSON.stringify({ version: CONSENT_VERSION, decidedAt: later(5).toISOString(), analytics: true }), T0)).toBeNull();
    expect(parseConsent(JSON.stringify({ version: CONSENT_VERSION, decidedAt: at, analytics: "yes" }), T0)).toBeNull();
    expect(parseConsent(null, T0)).toBeNull();
  });

  it("allows nothing non-essential before a choice", () => {
    expect(analyticsAllowed(memory(), T0)).toBe(false);
    expect(analyticsAllowed(null, T0)).toBe(false);
    expect(initialNotice(null).view).toBe("banner");
  });

  it("Reject means no analytics, for as long as the choice lasts", () => {
    const s = memory();
    saveConsent(s, false, T0);
    for (const d of [0, 30, 182]) expect(analyticsAllowed(s, later(d))).toBe(false);
    expect(initialNotice(readConsent(s, T0)).view).toBe("closed");
  });

  it("Accept allows analytics until the choice expires", () => {
    const s = memory();
    saveConsent(s, true, T0);
    expect(analyticsAllowed(s, later(1))).toBe(true);
    expect(analyticsAllowed(s, later(183))).toBe(false);
  });

  it("works when storage is blocked: nothing is remembered and nothing non-essential is allowed", () => {
    expect(() => saveConsent(blocked, true, T0)).not.toThrow();
    expect(readConsent(blocked, T0)).toBeNull();
    expect(analyticsAllowed(blocked, T0)).toBe(false);
  });
});

describe("Settings panel", () => {
  it("opens from the banner with analytics off, and Cancel returns to the banner without saving", () => {
    let st = initialNotice(null);
    st = noticeReducer(st, { type: "open-settings", current: false });
    expect(st).toMatchObject({ view: "settings", draftAnalytics: false });
    st = noticeReducer(st, { type: "toggle-analytics" });
    expect(st.draftAnalytics).toBe(true);
    st = noticeReducer(st, { type: "cancel" }); // Escape does the same
    expect(st.view).toBe("banner");
  });

  it("reopened from the footer shows the stored choice, and Cancel closes it again", () => {
    const s = memory();
    saveConsent(s, true, T0);
    let st = initialNotice(readConsent(s, T0));
    expect(st.view).toBe("closed");
    st = noticeReducer(st, { type: "open-settings", current: readConsent(s, T0)!.analytics });
    expect(st).toMatchObject({ view: "settings", draftAnalytics: true });
    st = noticeReducer(st, { type: "cancel" });
    expect(st.view).toBe("closed");
  });

  it("Save stores exactly the switch's position, and the notice closes", () => {
    const s = memory();
    let st = noticeReducer(initialNotice(null), { type: "open-settings", current: false });
    st = noticeReducer(st, { type: "toggle-analytics" });
    st = noticeReducer(st, { type: "toggle-analytics" });
    saveConsent(s, st.draftAnalytics, T0);
    st = noticeReducer(st, { type: "decided" });
    expect(st.view).toBe("closed");
    expect(analyticsAllowed(s, T0)).toBe(false);
  });

  it("Accept or Reject in the panel saves and closes, whether opened from the banner or the footer", () => {
    for (const analytics of [true, false]) {
      // From the banner (no choice yet).
      const fromBanner = memory();
      let st = noticeReducer(initialNotice(null), { type: "open-settings", current: false });
      saveConsent(fromBanner, analytics, T0);
      st = noticeReducer(st, { type: "decided" });
      expect(st.view).toBe("closed");
      expect(analyticsAllowed(fromBanner, T0)).toBe(analytics);
      expect(initialNotice(readConsent(fromBanner, T0)).view).toBe("closed");

      // From the footer link (an earlier, opposite choice is replaced).
      const fromFooter = memory();
      saveConsent(fromFooter, !analytics, T0);
      st = noticeReducer(initialNotice(readConsent(fromFooter, T0)), { type: "open-settings", current: !analytics });
      expect(st.view).toBe("settings");
      saveConsent(fromFooter, analytics, later(1));
      st = noticeReducer(st, { type: "decided" });
      expect(st.view).toBe("closed");
      expect(analyticsAllowed(fromFooter, later(1))).toBe(analytics);
      expect(readConsent(fromFooter, later(1))?.decidedAt).toBe(later(1).toISOString());
    }
  });

  it("the switch and Cancel do nothing outside the panel", () => {
    const banner = initialNotice(null);
    expect(noticeReducer(banner, { type: "toggle-analytics" })).toBe(banner);
    expect(noticeReducer(banner, { type: "cancel" })).toBe(banner);
  });
});
