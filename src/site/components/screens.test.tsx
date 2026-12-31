import { statSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { SCREEN_ALT } from "@/site/data/pages-copy";
import { SLIDE } from "@/site/motion/screens-motion";
import Product from "@/site/pages/product";
import { SRC, keepsTheRules, read, sceneCss } from "../../../scripts/test-kit/scenes";
import { PINNED } from "@/site/scroll-restore";
import { SCREENS } from "./screens";

const page = renderToStaticMarkup(createElement(MemoryRouter, null, createElement(Product)));
const scene = page.slice(page.indexOf('<section class="screens"'), page.indexOf('id="founder-assessment"'));
const css = sceneCss("Screens");
const motion = read("site", "motion", "screens-motion.tsx");

describe("The three screens (Product)", () => {
  it("shows the cohort, one startup and a profile page once each, sized, lazy and described", () => {
    const images = [...scene.matchAll(/<img [^>]*>/g)].map((m) => m[0]);
    expect(images).toHaveLength(3);
    SCREENS.forEach(({ name, width, height }, i) => {
      expect(images[i]).toContain(`width="${width}" height="${height}"`);
      expect(images[i]).toContain(`alt="${SCREEN_ALT[name].replace(/'/g, "&#x27;")}"`);
      expect(images[i]).toContain('loading="lazy"');
      expect(width).toBeLessThanOrEqual(1600);
      expect(statSync(join(SRC, "site", "assets", "product", `${name}.webp`)).size).toBeLessThan(150_000);
    });
  });

  it("marks every new word as pending", () => {
    const copy = read("site", "data", "pages-copy.ts");
    for (const line of copy.split("\n").filter((l) => /:\s*"|= "/.test(l))) expect(line).toMatch(/\/\/ pending Ebin$/);
    // The pictures' words name no stage and no proof.
    expect(Object.values(SCREEN_ALT).join(" ")).not.toMatch(/stage \d|proof|evidence|@|Merstra/i);
  });

  it("is its finished fan without motion: nothing is hidden or held", () => {
    expect(scene).toContain('data-screens-mode="still"');
    expect(scene).not.toMatch(/data-stage-ready|opacity|style=/);
    // Only while its motion is on its way are the places empty, and only then is there a reserve.
    expect(css).toMatch(/\[data-screens-mode="pin"\] \[data-scene-stage\]:not\(\[data-stage-ready\]\) \.screens-card \{\s*visibility: hidden;/);
    expect(css.match(/visibility|opacity/g)).toHaveLength(1);
    expect(css).toMatch(/\[data-screens-mode="pin"\] \.screens-reserve/);
  });

  it("stands in perspective, about 14 degrees turned, each nearer than the last; less turned on phones", () => {
    expect(css).toContain("-webkit-perspective: 1400px;\n  perspective: 1400px;");
    const [phone, side] = css.split("@media");
    expect(phone).toContain("rotateY(-6deg)");
    expect([...side!.matchAll(/translateZ\((-?\d+)px\) rotateY\(-14deg\)|transform: (rotateY)\(-14deg\)/g)].map((m) => (m[2] ? 0 : Number(m[1])))).toEqual([-160, -80, 0]);
    // The shadow is an element of its own, before the picture, and nothing round them is cut off or filtered.
    expect(scene).toMatch(/<span aria-hidden="true" class="screens-shadow"><\/span><img/);
    expect(css).not.toMatch(/overflow: hidden|filter|preserve-3d/);
    expect(css.match(/will-change[^;]*/g)).toEqual(["will-change: transform"]);
  });

  it("slides them in one after another and leaves a hold, held by CSS and measured before Back returns", () => {
    expect(SLIDE.at).toEqual([...SLIDE.at].sort((a, b) => a - b));
    expect(SLIDE.at[2] + SLIDE.duration).toBeLessThan(0.95);
    expect(css).toMatch(/position: sticky;\s*top: 88px;/);
    expect(motion).not.toMatch(/\bpin:/);
    expect(PINNED).toContain('[data-screens-mode="pin"]');
    expect(motion).toContain('stage.setAttribute(READY_ATTR, "");');
  });

  it("keeps the scenes' rules", () => keepsTheRules(["site/components/screens.tsx", "site/motion/screens-motion.tsx", "site/data/pages-copy.ts"], css));
});
