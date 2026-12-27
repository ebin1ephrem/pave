import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The shared-UI interaction polish (src/index.css, between the interaction-polish markers) runs in the
 * founder app too, so it is CSS only and follows the motion rules: inside prefers-reduced-motion:
 * no-preference, nothing over 400ms, ease-out, no loops, no shadows or gradients of its own, and no
 * pointer tracking or GSAP anywhere outside the public site.
 */
const css = readFileSync(join(process.cwd(), "src", "index.css"), "utf8");
const start = css.indexOf("interaction-polish:start */");
const end = css.indexOf("/* interaction-polish:end */");
const polish = css.slice(start + "interaction-polish:start */".length, end);
const noComments = polish.replace(/\/\*[\s\S]*?\*\//g, "");

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : /\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}
const src = join(process.cwd(), "src");
const code = files(src).map((path) => ({ path: relative(src, path).split(sep).join("/"), text: readFileSync(path, "utf8") }));

describe("interaction polish (shared UI, CSS only)", () => {
  it("has one marked block with at least one rule", () => {
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    expect(noComments).toMatch(/\{[^}]*:[^}]*\}/);
  });

  it("puts every rule inside @media (prefers-reduced-motion: no-preference)", () => {
    // Walk the braces: every top-level block must be such a media query.
    let depth = 0;
    let head = "";
    for (const ch of noComments) {
      if (ch === "{") {
        if (depth === 0) expect(head.trim()).toMatch(/^@media \(prefers-reduced-motion: no-preference\)/);
        depth++;
        head = "";
      } else if (ch === "}") {
        depth--;
        head = "";
      } else if (depth === 0) head += ch;
    }
    expect(depth).toBe(0);
    expect(head.trim()).toBe("");
  });

  it("keeps every duration at or under 400ms, eases out, and never loops", () => {
    const durations = [...noComments.matchAll(/(\d*\.?\d+)(ms|s)\b/g)].map((m) => Number(m[1]) * (m[2] === "s" ? 1000 : 1));
    expect(durations.length).toBeGreaterThan(0);
    for (const ms of durations) expect(ms).toBeLessThanOrEqual(400);
    expect(noComments).not.toMatch(/infinite|animation-iteration-count|alternate/);
    for (const m of noComments.matchAll(/transition:([^;]+);/g)) {
      for (const part of m[1]!.split(",")) expect(part).toMatch(/var\(--ease-out-soft\)|ease-out/);
    }
    expect(css).toContain("--ease-out-soft: cubic-bezier(0.22, 1, 0.36, 1);");
  });

  it("adds no shadow, glow, gradient, blur, glass or 3D of its own, and no colour outside the palette", () => {
    // The search field keeps the existing focus ring (box-shadow is only named in its transition list).
    const declarations = [...noComments.matchAll(/([\w-]+)\s*:\s*([^;{}]+);/g)].map((m) => ({ prop: m[1]!, value: m[2]! }));
    for (const { prop, value } of declarations) {
      expect(prop).not.toMatch(/^(box-shadow|text-shadow|filter|backdrop-filter|perspective|background)/);
      expect(value).not.toMatch(/gradient|blur|drop-shadow|rotate[XYZ3]|translate3d|perspective|#[0-9a-f]{3,8}\b|rgba?\(/i);
    }
  });

  it("adds no pointer or mouse move listeners outside the public site's cursor and its home hero", () => {
    const moves = code.filter((f) => /mousemove|pointermove|onMouseMove|onPointerMove/.test(f.text)).map((f) => f.path);
    expect(moves).toEqual(["site/components/site-cursor.tsx", "site/motion/hero-flow.ts"]);
  });

  it("imports GSAP only under src/site", () => {
    const users = code.filter((f) => /from\s+["']gsap|import\(\s*["']gsap/.test(f.text)).map((f) => f.path);
    expect(users.length).toBeGreaterThan(0);
    for (const path of users) expect(path.startsWith("site/")).toBe(true);
  });
});
