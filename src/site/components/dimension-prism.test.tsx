import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { DIMENSION_DETAILS } from "@/site/content";
import { EDGE } from "@/site/motion/prism-motion";
import Framework from "@/site/pages/framework";
import { PINNED } from "@/site/scroll-restore";
import { keepsTheRules, read, sceneCss } from "../../../scripts/test-kit/scenes";
import { FACES, facingAt, sideOf, turnFor } from "./dimension-prism-geometry";

const page = renderToStaticMarkup(createElement(MemoryRouter, null, createElement(Framework)));
const scene = page.slice(page.indexOf('<div class="prism"'), page.indexOf('id="scoring"'));
const object = scene.slice(0, scene.indexOf('class="prism-texts"'));
const css = sceneCss("Prism");
const motion = read("site", "motion", "prism-motion.tsx");
const names = DIMENSION_DETAILS.map((d) => d.name);

describe("The prism (Framework)", () => {
  it("carries the six names the site already uses, one to a side, and no stages", () => {
    expect([...object.matchAll(/class="prism-name">([^<]+)</g)].map((m) => m[1])).toEqual(names);
    expect(new Set(FACES.map(sideOf)).size).toBe(6);
    expect(object.replace(/<[^>]*>/g, " ")).not.toMatch(/stage|explore|validate|scale|\d/i);
    // Decorative: the same six names are the texts' headings, in the same order.
    expect(object).toMatch(/^<div class="prism" data-prism-mode="still"><div aria-hidden="true"/);
    expect([...scene.matchAll(/<h3[^>]*>([^<]+)</g)].map((m) => m[1])).toEqual(names);
    expect(scene.match(/data-scene-text=""/g)).toHaveLength(6);
  });

  it("is the roadmap's own prism with its shading: a hexagon with six sides", () => {
    expect(read("site", "components", "dimension-prism.tsx")).toContain('import { Prism } from "./roadmap";');
    expect(object).toContain('data-roadmap-shaded=""');
    expect(object.match(/rp-face rp-side rp-side-\d/g)).toHaveLength(6);
  });

  it("brings each name to the front in turn, one side at a time, the next from the right", () => {
    for (const i of FACES) expect(facingAt(i, turnFor(i))).toBe(0);
    for (const i of FACES.slice(1)) {
      expect(turnFor(i) - turnFor(i - 1)).toBe(60);
      // Side k faces 60k degrees round to the left, so 300 is to the right.
      expect(facingAt(i, turnFor(i - 1))).toBe(300);
    }
  });

  it("turns only with the page: scrubbed, held by CSS, with no loop of its own", () => {
    expect(motion).toContain("scrub: true");
    expect(motion).not.toMatch(/repeat|yoyo|\bpin:/);
    expect(css).toMatch(/\[data-prism-mode="pin"\] \.prism-stage \{[^}]*position: sticky;/);
    expect(css).not.toMatch(/animation|@keyframes/);
    // Never two sides edged at once.
    expect(EDGE.out).toBeLessThan(EDGE.in);
    expect(PINNED).toContain('[data-prism-mode="pin"]');
  });

  it("stands still with the first name in front and edged without motion, over texts that are simply there", () => {
    expect(css).toMatch(/\.prism-edge\[data-prism-edge="0"\] \{\s*opacity: 1;/);
    expect(object.match(/data-prism-edge="\d"/g)).toHaveLength(6);
    for (const rule of css.match(/[^{}]*\{[^}]*(?:position: sticky|min-height: \d)[^}]*\}/g) ?? []) expect(rule).toContain('[data-prism-mode="pin"]');
  });

  it("is safe in Safari: prefixed, and nothing round the 3D is clipped, filtered or faded", () => {
    expect(css).toContain("-webkit-transform-style: preserve-3d;");
    expect(css).toContain("-webkit-perspective:");
    expect(css).not.toMatch(/overflow(-[xy])?: (hidden|auto|scroll)|filter/);
    for (const [, selector, body] of css.matchAll(/([^{}]+)\{([^}]*)\}/g)) if (/opacity/.test(body!)) expect(selector).toContain(".prism-edge");
    expect(css.match(/will-change[^;]*/g)).toEqual(["will-change: transform"]);
  });

  it("keeps the scenes' rules", () => keepsTheRules(["site/components/dimension-prism.tsx", "site/components/dimension-prism-geometry.ts", "site/motion/prism-motion.tsx"], css));
});
