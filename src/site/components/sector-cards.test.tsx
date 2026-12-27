import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import Home from "@/site/pages/home";
import { BUILD } from "@/site/motion/sector-motion";
import { SectorDrawing, type Sector } from "./sector-drawings";
import { BOARD_POSES, BULB, CELLS, HALL } from "./sector-geometry";

const read = (...p: string[]) => readFileSync(join(__dirname, "..", "..", ...p), "utf8").replace(/\r\n/g, "\n");
const css = read("index.css");
const block = css.slice(css.indexOf("/* The sector cards (src/site/components/sector-cards.tsx)"), css.indexOf("/* The home page's ending (src/site/components/closing.tsx)"));
const page = renderToStaticMarkup(<MemoryRouter><Home /></MemoryRouter>);
const cards = [...page.matchAll(/<a [^>]*data-sector-card=""[^>]*>[\s\S]*?<\/a>/g)].map((m) => m[0]);
const SECTORS: Sector[] = ["incubators", "accelerators", "universities", "government"];

describe("the sector cards", () => {
  it("keep their four titles and lines, word for word, each card one link, and nothing else to read", () => {
    expect(cards.map((c) => c.replace(/<[^>]+>/g, "|").split("|").filter(Boolean))).toEqual([
      ["Incubators", "A Benchmark for every incubatee and a record of what your support changed."],
      ["Accelerators", "Measurable movement within a fixed program window."],
      ["Universities", "One consistent way to assess spin-outs and student ventures."],
      ["Government and donor programs", "The same measure across many implementing partners."],
    ]);
    expect(cards.map((c) => c.match(/data-sector="(\w+)"/)![1])).toEqual(SECTORS);
    for (const c of cards) expect(c).toMatch(/<div aria-hidden="true" class="sector-art"/);
    expect(cards.join("")).not.toContain("lucide");
  });

  it("are held by CSS below the header only when pinned, about 80 by 62 percent of the window, the drawing changing sides", () => {
    expect(page).toContain('data-sectors-mode="still"');
    expect(block.match(/position: sticky/g)).toHaveLength(1);
    const pinned = block.slice(block.indexOf('[data-sectors-mode="pin"] .sector-card'));
    expect(pinned).toMatch(/position: sticky;\s*top: calc\(19svh \+ 20px\);\s*width: min\(80vw, 1540px\);\s*height: 62svh;/);
    // Clear of the floating header (74px) by 12px or more, and whole in the window.
    for (const vh of [700, 800, 910]) {
      expect(0.19 * vh + 20).toBeGreaterThanOrEqual(86);
      expect(0.81 * vh + 20).toBeLessThan(vh);
    }
    expect(block).toMatch(/\.sector-slot:nth-child\(even\) \.sector-words \{\s*order: 1;/);
    // The cards themselves never fade or slide in.
    expect(block).not.toMatch(/transition|animation|opacity/);
    expect(page.match(/data-reveal[^>]*>\s*<div class="sectors"/)).toBeNull();
  });

  it("uses tokens only, with the one marked glow", () => {
    expect(block).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(/i);
    expect(block.match(/gradient\(/g)).toHaveLength(1);
    expect(block).toMatch(/Approved exception: a very soft lime glow behind the drawing only \(pending Ebin\)\. \*\/\s*\.sector-glow \{/);
  });
});

describe("the drawings", () => {
  it("each have under 150 elements and are finished as they stand, without motion", () => {
    for (const sector of SECTORS) {
      const svg = renderToStaticMarkup(<SectorDrawing sector={sector} />);
      expect(svg.match(/<(?!\/)/g)!.length, sector).toBeLessThan(150);
      expect(svg, sector).not.toMatch(/opacity|transform|style=|NaN/);
    }
  });

  it("have the parts their stories need", () => {
    expect(CELLS).toHaveLength(7);
    expect(new Set(CELLS.filter((c) => c.order).map((c) => c.from.map((n) => n.toFixed(2)).join())).size).toBe(6);
    const order = BULB.map((s) => s.part);
    expect(order.lastIndexOf("screw")).toBeLessThan(order.indexOf("neck"));
    expect(order.lastIndexOf("neck")).toBeLessThan(order.indexOf("dome"));
    BULB.slice(1).forEach((s, i) => expect(s.y).toBeLessThan(BULB[i]!.y));
    expect(BOARD_POSES.at(-1)!.top[3]![1]).toBeGreaterThan(BOARD_POSES[0]!.top[3]![1]);
    expect([HALL.steps.length, HALL.columns.length]).toEqual([3, 5]);
  });

  it("are finished exactly when the card is held: every tween ends by 1, and every part ends in its place", () => {
    for (const sector of SECTORS) {
      const svg = renderToStaticMarkup(<SectorDrawing sector={sector} />);
      const ends: number[] = [];
      const last = new Map<string, number>();
      const note = (target: unknown, to: Record<string, unknown>, at: number) => {
        ends.push(at + (to.duration as number));
        for (const key of ["x", "y", "rotation", "strokeDashoffset"]) if (key in to) last.set(`${(target as { id: string }[])[0]?.id ?? (target as { id: string }).id}.${key}`, to[key] as number);
        if ("opacity" in to) expect(to.opacity, sector).toBe(1);
      };
      const timeline = { fromTo: (t: unknown, _: object, to: Record<string, unknown>, at: number) => note(t, to, at), to: (t: unknown, to: Record<string, unknown>, at: number) => note(t, to, at) };
      const parts = (name: string) => Array.from({ length: svg.split(`data-part="${name}"`).length - 1 }, (_, i) => ({ id: `${name}${i}`, querySelector: (s: string) => ({ id: s }) }));
      BUILD[sector](timeline as never, parts as never);
      expect(Math.max(...ends), sector).toBeLessThanOrEqual(1 + 1e-9);
      expect(Math.max(...ends), sector).toBeGreaterThan(0.95);
      for (const [key, value] of last) expect(value, `${sector} ${key}`).toBe(0);
    }
  });
});
