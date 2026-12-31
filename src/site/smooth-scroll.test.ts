import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { REDUCED_MOTION_QUERY, anchorBehavior, goToAnchor, prefersReducedMotion } from "./smooth-scroll";

const media = (reduce: boolean) => (query: string) => ({ matches: query === REDUCED_MOTION_QUERY && reduce });

function fakeTarget({ tabindex, focusable = false }: { tabindex?: string; focusable?: boolean } = {}) {
  const attrs = new Map<string, string>(tabindex === undefined ? [] : [["tabindex", tabindex]]);
  return {
    attrs,
    scrolled: [] as ScrollIntoViewOptions[],
    focused: [] as (FocusOptions | undefined)[],
    scrollIntoView(o: ScrollIntoViewOptions) {
      this.scrolled.push(o);
    },
    focus(o?: FocusOptions) {
      this.focused.push(o);
    },
    hasAttribute: (n: string) => attrs.has(n),
    setAttribute: (n: string, v: string) => void attrs.set(n, v),
    matches: () => focusable,
  };
}

afterEach(() => vi.unstubAllGlobals());

describe("reduced motion is the off switch", () => {
  it("scrolls smoothly only when no reduced motion is asked for", () => {
    expect(anchorBehavior(false)).toBe("smooth");
    expect(anchorBehavior(true)).toBe("auto");
  });

  it("reads the preference, and treats an unknown preference as reduced", () => {
    expect(prefersReducedMotion(media(true))).toBe(true);
    expect(prefersReducedMotion(media(false))).toBe(false);
    expect(prefersReducedMotion(undefined)).toBe(true);
  });

  it("jumps instantly to an anchor when reduced motion is on", () => {
    vi.stubGlobal("window", { matchMedia: media(true) });
    const t = fakeTarget();
    goToAnchor(t, { smooth: true });
    expect(t.scrolled).toEqual([{ behavior: "auto", block: "start" }]);
  });

  it("glides to an anchor on the same page when motion is welcome", () => {
    vi.stubGlobal("window", { matchMedia: media(false) });
    const t = fakeTarget();
    goToAnchor(t, { smooth: true });
    expect(t.scrolled).toEqual([{ behavior: "smooth", block: "start" }]);
  });

  it("jumps instantly when arriving from another page, whatever the preference", () => {
    vi.stubGlobal("window", { matchMedia: media(false) });
    const t = fakeTarget();
    goToAnchor(t, { smooth: false });
    expect(t.scrolled).toEqual([{ behavior: "auto", block: "start" }]);
  });
});

describe("keyboard focus follows the anchor", () => {
  it("focuses the target without a second scroll, making a plain section focusable by script only", () => {
    const t = fakeTarget();
    goToAnchor(t, { smooth: false });
    expect(t.focused).toEqual([{ preventScroll: true }]);
    expect(t.attrs.get("tabindex")).toBe("-1");
  });

  it("leaves the tabindex of targets that already take focus alone", () => {
    const link = fakeTarget({ focusable: true });
    goToAnchor(link, { smooth: false });
    expect(link.attrs.has("tabindex")).toBe(false);

    const own = fakeTarget({ tabindex: "0" });
    goToAnchor(own, { smooth: false });
    expect(own.attrs.get("tabindex")).toBe("0");
  });
});

describe("never takes over scrolling", () => {
  const source = readFileSync(join(__dirname, "smooth-scroll.ts"), "utf8");

  it("adds no listeners and does not touch the wheel, touch or keys", () => {
    expect(source).not.toMatch(/addEventListener|preventDefault|on(Wheel|Touch|Key)|["'](wheel|touch\w*|key\w*)["']/);
  });

  it("stores and sends nothing", () => {
    expect(source).not.toMatch(/localStorage|sessionStorage|document\.cookie|indexedDB|fetch\(|sendBeacon|XMLHttpRequest/);
  });

  it("is what the site layout uses for #targets", () => {
    const layout = readFileSync(join(__dirname, "components", "site-layout.tsx"), "utf8");
    expect(layout).toContain('import { goToAnchor } from "@/site/smooth-scroll";');
    expect(layout).toContain("goToAnchor(el, { smooth: samePage });");
  });
});

describe("back to top while the cookie notice is open", () => {
  it("is hidden (out of sight and out of the tab order)", () => {
    const css = readFileSync(join(__dirname, "..", "index.css"), "utf8");
    expect(css).toMatch(/html\[data-cookie-notice="open"\] \.site-to-top \{\s*visibility: hidden;/);
    const notice = readFileSync(join(__dirname, "components", "cookie-notice.tsx"), "utf8");
    expect(notice).toContain('root.dataset.cookieNotice = "open";');
  });

  it("goes back to the top instantly with reduced motion", () => {
    const chrome = readFileSync(join(__dirname, "components", "scroll-chrome.tsx"), "utf8");
    expect(chrome).toMatch(/behavior: reduce \? "auto" : "smooth"/);
  });
});
