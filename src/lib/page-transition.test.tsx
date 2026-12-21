import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { PageTransition, focusPageHeading, shouldMoveFocus } from "./page-transition";

function fakeNode(tabindex?: string) {
  const attrs = new Map<string, string>(tabindex === undefined ? [] : [["tabindex", tabindex]]);
  return {
    attrs,
    focused: [] as (FocusOptions | undefined)[],
    focus(o?: FocusOptions) {
      this.focused.push(o);
    },
    hasAttribute: (n: string) => attrs.has(n),
    setAttribute: (n: string, v: string) => void attrs.set(n, v),
  };
}

describe("focus after a route change", () => {
  const base = { previous: "/product", pathname: "/pricing", hash: "", focusInside: false };

  it("moves to the new page when the path changed", () => {
    expect(shouldMoveFocus(base)).toBe(true);
  });

  it("stays put on the first page load", () => {
    expect(shouldMoveFocus({ ...base, previous: null })).toBe(false);
  });

  it("stays put when the path did not change", () => {
    expect(shouldMoveFocus({ ...base, previous: "/pricing" })).toBe(false);
  });

  it("leaves #targets to the anchor scroll, which focuses the target itself", () => {
    expect(shouldMoveFocus({ ...base, hash: "#stages" })).toBe(false);
  });

  it("does not take focus from something the page focused itself", () => {
    expect(shouldMoveFocus({ ...base, focusInside: true })).toBe(false);
  });

  it("focuses the page's h1, by script only and without scrolling", () => {
    const h1 = fakeNode();
    const container = { ...fakeNode(), querySelector: (s: string) => (s === "h1" ? h1 : null) };
    expect(focusPageHeading(container)).toBe(h1);
    expect(h1.focused).toEqual([{ preventScroll: true }]);
    expect(h1.attrs.get("tabindex")).toBe("-1");
    expect(container.focused).toEqual([]);
  });

  it("falls back to the page itself when it has no h1", () => {
    const container = { ...fakeNode(), querySelector: () => null };
    focusPageHeading(container);
    expect(container.focused).toEqual([{ preventScroll: true }]);
    expect(container.attrs.get("tabindex")).toBe("-1");
  });

  it("keeps a heading's own tabindex", () => {
    const h1 = fakeNode("0");
    focusPageHeading({ ...fakeNode(), querySelector: () => h1 });
    expect(h1.attrs.get("tabindex")).toBe("0");
  });
});

describe("the transition", () => {
  const css = readFileSync(join(__dirname, "page-transition.css"), "utf8");

  it("renders the page straight away, inside a wrapper that only animates", () => {
    const html = renderToStaticMarkup(
      <MemoryRouter initialEntries={["/pricing"]}>
        <PageTransition routeKey="/pricing">
          <h1>Pricing</h1>
        </PageTransition>
      </MemoryRouter>,
    );
    expect(html).toBe('<div data-page-transition="" class="page-enter outline-none"><h1>Pricing</h1></div>');
  });

  it("animates only for people with no reduced-motion preference, on screen", () => {
    const outside = css.replace(/@media screen and \(prefers-reduced-motion: no-preference\) \{[\s\S]*?\n\}/, "");
    expect(outside).not.toMatch(/animation\s*:/);
    expect(css).toMatch(/@media screen and \(prefers-reduced-motion: no-preference\) \{\s*\.page-enter \{\s*animation: page-enter/);
  });

  it("is shorter than 200ms", () => {
    const ms = Number(css.match(/animation: page-enter (\d+)ms/)?.[1]);
    expect(ms).toBeGreaterThan(0);
    expect(ms).toBeLessThan(200);
  });

  it("changes only opacity and transform, and leaves nothing applied afterwards", () => {
    const frames = css.match(/@keyframes page-enter \{([\s\S]*?)\n\}/)?.[1] ?? "";
    const props = [...frames.matchAll(/([a-z-]+)\s*:/g)].map((m) => m[1]);
    expect(new Set(props)).toEqual(new Set(["opacity", "transform"]));
    expect(css).not.toMatch(/animation:[^;]*\b(both|forwards)\b/);
  });

  it("wraps the public site's pages and the app's pages", () => {
    const site = readFileSync(join(__dirname, "..", "site", "components", "site-layout.tsx"), "utf8");
    const app = readFileSync(join(__dirname, "..", "components", "shell", "app-shell.tsx"), "utf8");
    expect(site).toContain("<PageTransition routeKey={pathname}>");
    expect(app).toContain("<PageTransition>{children}</PageTransition>");
  });

  it("stores and sends nothing", () => {
    const source = readFileSync(join(__dirname, "page-transition.tsx"), "utf8");
    expect(source).not.toMatch(/localStorage|sessionStorage|document\.cookie|indexedDB|fetch\(|sendBeacon|XMLHttpRequest|addEventListener/);
  });
});
