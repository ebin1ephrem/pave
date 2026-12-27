import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DIMENSIONS } from "../../../framework/schema";
import { COHORT_RESULTS } from "@/site/cohort-results-content";
import { COHORT_GRID } from "@/site/data/cohort-grid-data";
import { gridMode } from "@/site/motion/grid-motion";
import { GRID_SCREENS, GRID_TOP, LAND, MORPH, PANEL, SETTLE, TOTAL, arrivals, flightOf } from "./cohort-flight";
import { CohortGrid } from "./cohort-grid";

const read = (...p: string[]) => readFileSync(join(__dirname, "..", "..", ...p), "utf8").replace(/\r\n/g, "\n");
const css = read("index.css");
const motion = read("site", "motion", "grid-motion.tsx");
const block = css.slice(css.indexOf("/* The cohort grid (src/site/components/cohort-grid.tsx)"), css.indexOf("/* The sector cards (src/site/components/sector-cards.tsx)"));
const render = (sample: boolean) => renderToStaticMarkup(<CohortGrid words={<p>words</p>} rows={COHORT_GRID} sample={sample} figures={COHORT_RESULTS} />);

describe("the cohort grid", () => {
  const html = render(true);
  it("shows every startup's stage in every dimension, from Benchmark to Endline, and the four figures", () => {
    expect([...html.matchAll(/<th scope="row">([^<]+)<\/th>/g)].map((m) => m[1])).toEqual(COHORT_GRID.map((r) => r.name));
    expect([...html.matchAll(/data-grid-head="">([^<]+)</g)].map((m) => m[1])).toEqual(DIMENSIONS.map((d) => d.name));
    const cells = [...html.matchAll(/<td class="cohort-cell">(.*?)<\/td>/g)].map((m) => m[1]!.replace(/<span aria-hidden[^>]*>[^<]*<\/span>/g, "").replace(/<[^>]+>/g, ""));
    expect(cells).toEqual(COHORT_GRID.flatMap((r) => r.benchmark.map((from, d) => `Stage ${from} to Stage ${r.endline[d]}`)));
    for (const f of COHORT_RESULTS) expect(html).toContain(`<dt>${f.label}</dt><dd>${f.value}</dd>`);
  });

  it("carries the sample chip exactly while its data is a placeholder", () => {
    expect(html).toContain("Sample data");
    expect(render(false)).not.toContain("Sample data");
  });

  it("without motion is simply there: no pin, no reserve, no balls, nothing hidden", () => {
    expect(html).toContain('data-grid-mode="still"');
    expect(html).not.toMatch(/data-flight|data-grid-reserve|100vh|style=/);
    const on = { motion: true, fine: true, wide: true, failed: false };
    expect(gridMode(on)).toBe("pin");
    for (const off of [{ motion: false }, { fine: false }, { wide: false }, { failed: true }]) expect(gridMode({ ...on, ...off })).toBe("still");
    expect(block).toMatch(/\[data-grid-mode="pin"\] \.cohort-panel \{\s*opacity: 0;/);
    expect(block.match(/opacity: 0/g)).toHaveLength(3);
  });

  it("lights only the ovals inside the cell under the mouse, by CSS alone", () => {
    expect([...block.matchAll(/^\s*([^\n{]*:hover[^\n{]*) \{/gm)].map((m) => m[1])).toEqual([".cohort-cell:hover .pill"]);
    expect(block).toMatch(/\.cohort-cell:hover \.pill \{\s*translate: 0 -2px;\s*border-color: var\(--color-accent\);\s*background: var\(--color-accent\);/);
    expect(block).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(/i);
  });
});

describe("the flight from the roadmap's chart", () => {
  it("lands the six in a shuffled order that never changes, each once", () => {
    const order = arrivals();
    expect(arrivals()).toEqual(order);
    expect([...order].sort()).toEqual([0, 1, 2, 3, 4, 5]);
    expect(order).not.toEqual([0, 1, 2, 3, 4, 5]);
    expect(order).not.toEqual([5, 4, 3, 2, 1, 0]);
  });

  it("leaves after the names have become balls, lands only once the grid is pinned, and shows the grid after the last", () => {
    // The page travels one window and a little more before the grid is pinned.
    const pinnedAt = (1.02 / (1.02 + GRID_SCREENS)) * TOTAL;
    for (let k = 0; k < 6; k++) {
      expect(flightOf(k).leave).toBeGreaterThanOrEqual(MORPH.at + MORPH.duration);
      expect(flightOf(k).land).toBeGreaterThan(pinnedAt);
    }
    expect(LAND.from).toBe(flightOf(0).land);
    expect(flightOf(5).land + SETTLE.duration).toBeLessThanOrEqual(PANEL.at);
    // Held, finished, for the last part of the pin.
    expect(TOTAL - PANEL.at - PANEL.duration).toBeGreaterThanOrEqual(8);
  });

  it("pins clear of the header for one screen, measures again on every refresh, and moves by transform and opacity only", () => {
    expect(GRID_TOP).toBeGreaterThanOrEqual(74 + 12);
    expect(block).toContain(`--grid-top: ${GRID_TOP}px;`);
    expect(read("site", "components", "cohort-grid.tsx")).toContain(`h-[${GRID_SCREENS * 100}vh]`);
    expect(motion.match(/invalidateOnRefresh: true/g)).toHaveLength(2);
    expect(motion).not.toMatch(/\b(width|height|top|left|margin\w*):\s*["\d(]|setTimeout|setInterval|requestAnimationFrame|repeat:|yoyo/);
    expect(motion).toContain('clearProps: "all"');
    expect(read("site", "motion", "roadmap-motion.tsx")).not.toMatch(/grid|flight/i);
  });
});
