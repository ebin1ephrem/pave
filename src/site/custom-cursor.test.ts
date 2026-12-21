import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = join(__dirname, "..");
const css = readFileSync(join(__dirname, "custom-cursor.css"), "utf8");
const rules = css.replace(/\/\*[\s\S]*?\*\//g, "");

/** The body of the one @media block, and what sits outside it. */
const media = rules.match(/@media ([^{]+)\{([\s\S]*)\}\s*$/);
const condition = media?.[1] ?? "";
const inside = media?.[2] ?? "";
const outside = media ? rules.replace(media[0], "") : rules;

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return sources(p);
    return /\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [p] : [];
  });
}

describe("custom cursor: when it is on", () => {
  it("is all inside one media query; nothing applies outside it", () => {
    expect(media).not.toBeNull();
    expect(outside.trim()).toBe("");
  });

  it("is off for touch and pens (coarse pointers) and for screens with no hover", () => {
    expect(condition).toContain("(pointer: fine)");
    expect(condition).toContain("(hover: hover)");
    expect(condition).not.toMatch(/\bor\b|,/);
  });

  it("is off for reduced motion", () => {
    expect(condition).toContain("(prefers-reduced-motion: no-preference)");
  });

  it("is on the public site only", () => {
    const selectors = [...inside.matchAll(/([^{}]+)\{/g)].map((m) => (m[1] ?? "").trim());
    expect(selectors.length).toBeGreaterThan(0);
    for (const s of selectors) expect(s.startsWith(".site")).toBe(true);
  });
});

describe("custom cursor: keeps the system cursor where it matters", () => {
  const ruleFor = (cursor: string) => inside.match(new RegExp(`([^{}]+)\\{\\s*cursor: ${cursor};\\s*\\}`))?.[1] ?? "";

  it("shows the hand on links and buttons", () => {
    const sel = ruleFor("pointer");
    for (const s of ["a[href]", "button", "select", "summary", '[role="button"]', '[role="switch"]', '[type="checkbox"]', '[type="radio"]', '[type="submit"]']) {
      expect(sel).toContain(s);
    }
  });

  it("shows the text cursor in fields", () => {
    const sel = ruleFor("text");
    for (const s of ["textarea", "input:not([type])", '[type="text"]', '[type="email"]', '[type="search"]', '[type="tel"]', '[type="url"]']) {
      expect(sel).toContain(s);
    }
  });

  it("keeps the system arrow as the fallback when the image cannot be used", () => {
    expect(inside).toMatch(/cursor:\s*url\("data:image\/svg\+xml,[^"]+"\)\s*\d+ \d+,\s*auto;/);
  });

  it("uses low specificity, so any control's own cursor still wins", () => {
    expect((inside.match(/\.site :where\(/g) ?? []).length).toBe(3);
  });
});

describe("custom cursor: cosmetic only", () => {
  it("sets nothing but the cursor, so no layout changes", () => {
    const props = [...inside.replace(/url\("[^"]*"\)/g, "").matchAll(/([a-z-]+)\s*:(?!where|not|is)/g)].map((m) => m[1]);
    expect(new Set(props)).toEqual(new Set(["cursor"]));
  });

  it("is CSS only: no script mentions it, so nothing tracks, stores or sends a pointer position", () => {
    const mentions = sources(SRC).filter((p) => /custom-cursor|cursor\s*=|\.style\.cursor/.test(readFileSync(p, "utf8")));
    expect(mentions).toEqual([]);
  });

  it("loads no image from anywhere: the cursor is drawn inline", () => {
    expect(inside).not.toMatch(/url\((?!"data:)/);
  });

  it("is loaded once, from index.css", () => {
    const index = readFileSync(join(SRC, "index.css"), "utf8");
    expect(index).toContain('@import "./site/custom-cursor.css" layer(components);');
  });
});
