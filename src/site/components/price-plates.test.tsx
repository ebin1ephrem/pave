import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { SITE } from "@/site/config";
import Pricing from "@/site/pages/pricing";
import { PINNED } from "@/site/scroll-restore";
import { keepsTheRules, read, sceneCss } from "../../../scripts/test-kit/scenes";

const page = renderToStaticMarkup(<MemoryRouter><Pricing now={new Date("2026-12-29T12:00:00Z")} /></MemoryRouter>);
const css = sceneCss("Plates");
const motion = read("site", "motion", "plates-motion.tsx");
const plates = page.split('<div class="plate" data-plate="').slice(1);
/** A plate's own rule on wide windows. */
const side = css.slice(css.indexOf("@media (min-width: 1024px)"));

describe("The plates (Pricing)", () => {
  it("are the page's four blocks, in its order, with their words as text and never in a canvas", () => {
    expect(plates.map((p) => p.slice(0, p.indexOf('"')))).toEqual(["price", "included", "volume", "pilot"]);
    const heads = ["Price", "What one evaluation includes", "Volume", "Pilot"];
    plates.forEach((p, i) => expect(p).toMatch(new RegExp(`<h2[^>]*>${heads[i]}</h2>`)));
    for (const item of SITE.pricing.included) expect(plates[1]).toContain(item.replace(/'/g, "&#x27;"));
    expect(plates.join("")).not.toContain("<canvas");
    // The plate's own shapes are decoration.
    for (const p of plates) expect(p.match(/<span aria-hidden="true" class="plate-(shadow|under|glass)">/g)).toHaveLength(3);
  });

  it("has the dark Price plate in front: nearer, higher and over the others", () => {
    expect(plates[0]).toContain('class="plate-words on-dark text-on-dark"');
    expect(plates.slice(1).join("")).not.toContain("on-dark text-on-dark");
    expect(side).toMatch(/\.plate\[data-plate="price"\] \{[^}]*--z: 60px;\s*--rise: 14px;/);
    expect(side.match(/--z:|--rise:/g)).toHaveLength(2);
    expect(["price", "included", "volume", "pilot"].map((n) => Number(new RegExp(`\\.plate\\[data-plate="${n}"\\] \\{[^}]*z-index: (\\d)`).exec(css)![1]))).toEqual([4, 3, 2, 1]);
  });

  it("is a wide hexagon: six corners, prefixed for Safari", () => {
    const clip = /-webkit-clip-path: polygon\(([^;]+)\);\s*clip-path: polygon\(([^;]+)\);/.exec(css)!;
    expect(clip[1]).toBe(clip[2]);
    expect(clip[1]!.replace(/calc\([^)]*\([^)]*\)\)|var\([^)]*\)/g, "x").split(",")).toHaveLength(6);
  });

  it("fans apart with the page, and stands apart without motion", () => {
    expect(page).toContain('data-plates-mode="still"');
    expect(css).toMatch(/\.plate \{[^}]*--fan: 1;/);
    // Closed from the first moment motion is on, so nothing jumps when the motion has loaded.
    expect(css).toMatch(/\[data-plates-mode="pin"\] \.plate \{\s*--fan: 0;/);
    expect(motion).toContain('{ "--fan": 0 }, { "--fan": 1, ease: "none"');
    expect(motion).toContain("scrub: true");
    expect(motion).not.toMatch(/opacity|\bpin:|repeat|yoyo/);
    expect(PINNED).toContain('[data-plates-mode="pin"]');
  });

  it("lifts under a mouse in plain CSS, and not under reduced motion", () => {
    expect(css).toMatch(/@media \(hover: hover\) and \(pointer: fine\) \{\s*\.plate-lift:hover \{\s*transform: translateY\(-6px\);/);
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\) \{\s*\.plate-lift,\s*\.plate-lift:hover \{\s*transform: none;/);
    expect(css).not.toMatch(/overflow: hidden|(?<!-)filter|opacity/);
  });

  it("keeps the scenes' rules", () => keepsTheRules(["site/components/price-plates.tsx", "site/motion/plates-motion.tsx"], css));
});
