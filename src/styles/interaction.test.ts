import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(join(__dirname, "interaction.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const index = readFileSync(join(__dirname, "..", "index.css"), "utf8");

describe("hover and focus states", () => {
  it("never removes or hides a focus ring", () => {
    expect(css).not.toMatch(/outline(-style|-width)?\s*:\s*(none|0)\b/);
    expect(css).not.toMatch(/outline-color\s*:\s*transparent/);
  });

  it("keeps the shared focus ring in index.css", () => {
    expect(index).toMatch(/:focus-visible \{\s*outline: 2px solid var\(--color-ink\);\s*outline-offset: 2px;/);
    expect(index).toMatch(/\.on-dark :focus-visible \{\s*outline-color: var\(--color-accent\);/);
    expect(index).toMatch(/\.field:focus \{\s*outline: none;\s*border-color: var\(--color-ink\);\s*box-shadow: 0 0 0 3px color-mix\(in srgb, var\(--color-accent\) 40%, transparent\);/);
  });

  it("shows what the keyboard reaches before the scroll has brought it in: the cohort grid and the closing card", () => {
    expect(index).toMatch(/\.cohort-panel:has\(:focus-visible\) \{\s*opacity: 1 !important;/);
    // The grid's frame clips, so its ring is drawn inside.
    expect(index).toMatch(/\.cohort-frame \[role="region"\]:focus-visible \{\s*outline-offset: -2px;/);
    expect(index).toMatch(/\.closing-card:has\(:focus-visible\),[^{]*\{\s*opacity: 1 !important;/);
  });

  it("adds hover only where there is a real hover, so touch keeps its press states", () => {
    const outsideMedia = css.replace(/@media \(hover: hover\) and \(pointer: fine\) \{[\s\S]*\}\s*$/, "");
    expect(outsideMedia).not.toMatch(/:hover/);
  });

  it("changes colours and lines only, never size or position", () => {
    const props = [...css.matchAll(/^\s*([a-z-]+)\s*:/gm)].map((m) => m[1]);
    for (const p of props) expect(["outline-offset", "border-color", "color", "background-color", "text-decoration-thickness", "transition"]).toContain(p);
  });

  it("is loaded once, from index.css", () => {
    expect(index).toContain('@import "./styles/interaction.css" layer(components);');
  });
});
