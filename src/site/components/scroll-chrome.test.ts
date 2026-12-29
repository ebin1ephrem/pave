import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BackToTop, CLEAR_PX, FLOAT_AFTER_PX, NARROW_PX, isCovering, scrollFraction } from "./scroll-chrome";

describe("scrollFraction", () => {
  it("runs from 0 at the top to 1 at the bottom", () => {
    expect(scrollFraction(0, 3000, 1000)).toBe(0);
    expect(scrollFraction(1000, 3000, 1000)).toBe(0.5);
    expect(scrollFraction(2000, 3000, 1000)).toBe(1);
  });

  it("stays within 0 and 1 when the browser overscrolls", () => {
    expect(scrollFraction(-40, 3000, 1000)).toBe(0);
    expect(scrollFraction(2100, 3000, 1000)).toBe(1);
  });

  it("is 0 on a page that does not scroll", () => {
    expect(scrollFraction(0, 800, 1000)).toBe(0);
  });
});

it("the header floats after about 40px of scroll", () => {
  expect(FLOAT_AFTER_PX).toBe(40);
});

describe("the back-to-top button", () => {
  const html = renderToStaticMarkup(createElement(BackToTop, { shown: true, focusId: "site-home", restRef: { current: null } }));
  const box = (left: number, top: number, width: number, height: number) => ({ left, top, right: left + width, bottom: top + height });
  // On a 320x568 phone: 44px, 4px from the corner.
  const button = box(272, 520, 44, 44);

  it("is 44px, and nearer the corner on the narrowest phones only", () => {
    expect(html).toMatch(/class="site-to-top fixed right-4 bottom-4 [^"]*\bsize-11\b[^"]* max-\[379px\]:right-1 max-\[379px\]:bottom-1 sm:right-6 sm:bottom-6"/);
  });

  it("stands in a labelled landmark of its own", () => {
    expect(html).toMatch(/^<nav aria-label="Back to top"><button type="button"[\s\S]*<\/button><\/nav>$/);
  });

  it("covers a line that ends under it or closer than the room around it, and nothing else", () => {
    expect(isCovering(button, [box(20, 530, 270, 20)])).toBe(true);
    expect(isCovering(button, [box(20, 530, 252 - CLEAR_PX + 1, 20)])).toBe(true);
    expect(isCovering(button, [box(20, 530, 252 - CLEAR_PX, 20)])).toBe(false);
    expect(isCovering(button, [box(20, 490, 280, 30 - CLEAR_PX)])).toBe(false);
    expect(isCovering(button, [box(20, 490, 280, 30 - CLEAR_PX), box(290, 515, 20, 28)])).toBe(true);
    expect(isCovering(button, [])).toBe(false);
  });

  it("steps aside on phones by fading only: it keeps its place in the tab order and shows with keyboard focus", () => {
    expect(NARROW_PX).toBe(640);
    const css = readFileSync(join(__dirname, "..", "..", "index.css"), "utf8");
    const rule = css.match(/\.site-to-top\[data-shown="true"\]\[data-aside\]:not\(:focus-visible\) \{([^}]*)\}/)![1]!;
    expect(rule.trim().split(/\s*;\s*/).filter(Boolean)).toEqual(["opacity: 0", "pointer-events: none"]);
    const source = readFileSync(join(__dirname, "scroll-chrome.tsx"), "utf8");
    expect(source).toContain('el.toggleAttribute("data-aside", window.innerWidth < NARROW_PX && isCovering(box, contentAt(box)));');
    // Only once the page is at rest: measuring the page while it scrolls would hold up the frames.
    expect(source.match(/restRef\.current\?\.\(\)/g)).toHaveLength(1);
    expect(source).toContain("rest = window.setTimeout(() => restRef.current?.(), REST_MS);");
    // Inert only while hidden, never for stepping aside.
    expect(source).toContain("useInert<HTMLElement>(!shown)");
  });
});

it("the skip link is the first thing in the header, and still goes to the main content", () => {
  const layout = readFileSync(join(__dirname, "site-layout.tsx"), "utf8");
  expect(layout.match(/Skip to content/g)).toHaveLength(1);
  const header = layout.slice(layout.indexOf("<header"), layout.indexOf("</header>"));
  expect(header).toMatch(/^<header[\s\S]*?\n {4}>\s*<a\s+href="#main"\s+className="sr-only [^"]*focus:not-sr-only focus:fixed focus:top-3 focus:left-3"\s*>\s*Skip to content\s*<\/a>/);
  expect(layout).toContain('<main id="main"');
});
