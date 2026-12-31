import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { SiteFooter } from "./components/site-layout";
import Home from "./pages/home";

/**
 * The home page's text on phones (src/site/home-phone.css). There is no browser here, so the size of each
 * audited class is worked out from the stylesheets: the phone rule when there is one, else the base rule in
 * src/index.css, at each phone width.
 */
const read = (...p: string[]) => readFileSync(join(__dirname, ...p), "utf8").replace(/\r\n/g, "\n");
const phone = read("home-phone.css").replace(/\/\*[\s\S]*?\*\//g, "");
const base = read("..", "index.css");
const QUERY = "@media (max-width: 767px), (pointer: coarse), (hover: none) {";
const WIDTHS = [360, 390, 430];
const HOME = ".site[data-home] ";

const phoneRules = [...phone.slice(phone.indexOf(QUERY) + QUERY.length).matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ selector: m[1]!.trim(), body: m[2]! }));
const phoneBody = (selector: string) => {
  const found = phoneRules.filter((r) => r.selector === HOME + selector);
  expect(found, selector).toHaveLength(1);
  return found[0]!.body;
};
const baseBody = (selector: string) => {
  const at = base.indexOf(`\n  ${selector} {\n`);
  expect(at, selector).toBeGreaterThan(-1);
  return base.slice(base.indexOf("{", at) + 1, base.indexOf("}", at));
};
const value = (body: string, name: string) => body.match(new RegExp(`(?:^|\\s)${name}: ([^;]+);`))?.[1];

/** A length in px at a window `width` wide. A unit of the climb is at least 0, so max(13px, u) is at least 13px. */
function px(length: string, width: number): number {
  const token = length.match(/^var\((--text-[\w-]+)\)$/)?.[1];
  if (token) return px(base.match(new RegExp(`${token}: ([^;]+);`))![1]!, width);
  const clamp = length.match(/^clamp\(([\d.]+)px, ([\d.]+)vw, ([\d.]+)px\)$/);
  if (clamp) return Math.min(Number(clamp[3]), Math.max(Number(clamp[1]), (Number(clamp[2]) * width) / 100));
  const least = length.match(/^max\(([\d.]+)px, calc\([\d.]+ \* var\(--u\)\)\)$/) ?? length.match(/^([\d.]+)px$/);
  if (!least) throw new Error(`cannot read ${length}`);
  return Number(least[1]);
}

/** [where the size is set, its rule, floor in px]. `phone` rules are in home-phone.css, `base` in index.css. */
type Row = readonly ["phone" | "base", string, number];
const bodyOf = ([from, selector]: Row) => (from === "phone" ? phoneBody(selector) : baseBody(selector));

const COPY: Row[] = [
  ["base", ".site .lede", 16],
  ["phone", ".climb-row-line", 16],
  ["base", ".problem-copy", 16],
  ["phone", ".roadmap-copy", 16],
  ["phone", ":is(.roadmap-dimension, .roadmap-report) .roadmap-copy", 16],
  ["phone", ".roadmap-item-copy", 16],
  ["base", ".sector-copy", 16],
];
const OTHER: Row[] = [
  // Body copy whose line height is a utility in the markup (checked in the browser), and buttons.
  ["phone", "[data-questions] details p", 16],
  ["phone", ".home-footer > :last-child :is(p, .site-link)", 16],
  ["phone", ".footer-ask :is(p, h2, label, .field)", 16],
  ["phone", 'main [data-slot="button"]', 16],
  ["phone", '.footer-ask form [data-slot="button"]', 16],
  ["phone", ".roadmap-item-title", 16],
  ["base", ".roadmap-title", 16],
  // Captions, source lines and the grid's rows.
  ["phone", ".climb-row-range", 14],
  ["phone", ".roadmap-counter", 14],
  ["phone", ".cohort-source", 14],
  ["phone", ".cohort-frame figcaption > .truncate", 14],
  ["phone", ".cohort-table", 14],
  ["phone", ".cohort-figures dt", 14],
  ["phone", ".home-footer > :last-child > :last-child :is(p, button)", 14],
  ["phone", '.footer-ask :is(.label, [data-step-status], [role="alert"], [id$="-error"])', 14],
  // Small uppercase labels and chips.
  ["phone", ".eyebrow", 12],
  ["phone", ".roadmap-chart-note > span", 12],
  ["phone", ".cohort-frame figcaption > :last-child:not(.truncate)", 12],
  ["phone", ".cohort-table thead th", 12],
  ["phone", ".cohort-cell .pill", 12],
  ["phone", ".cohort-arrow", 12],
  ["phone", ".home-footer > :last-child .uppercase", 12],
  ["base", ".roadmap-chip", 12],
  // Labels in the models and the chart.
  ["phone", ".climb-number", 13],
  ["phone", ".climb-label-range", 13],
  ["base", ".climb-label-name", 13],
  ["phone", ".roadmap-chart text", 13],
];

describe("the home page's text on phones", () => {
  it.each(WIDTHS)("is at least its floor at %ipx wide", (width) => {
    for (const row of [...COPY, ...OTHER]) {
      const size = value(bodyOf(row), "font-size");
      expect(size, row[1]).toBeDefined();
      expect(px(size!, width), row[1]).toBeGreaterThanOrEqual(row[2]);
    }
  });

  it("gives body copy a line height of 1.5 or more", () => {
    for (const row of COPY) {
      // The sector cards take their size from index.css and their line height from the phone rule.
      const body = row[1] === ".sector-copy" ? phoneBody(row[1]) : bodyOf(row);
      const lh = value(body, "line-height")!;
      expect(Number(lh.startsWith("var(") ? base.match(/--text-lead--line-height: ([\d.]+);/)![1] : lh), row[1]).toBeGreaterThanOrEqual(1.5);
    }
  });

  it("keeps the tiers' names at 13px as the camera draws them, and the model's box wide enough for them", () => {
    // The camera stands 2000 units off and 800 further back; the names are scaled by 1.2 to make up for part of
    // it. The Benchmark's is the furthest, and was measured at 0.83 of its size.
    expect(px(value(phoneBody(".rp-tiername"), "font-size")!, 360) * 0.83).toBeGreaterThanOrEqual(13);
    expect(value(phoneBody('[data-roadmap-layout="list"] .roadmap-object'), "aspect-ratio")).toBe("620 / 550");
    expect(value(phoneBody('[data-roadmap-layout="list"] .rp-view'), "--u")).toBe("calc(100cqw / 620)");
  });

  it("leaves room over the model for the Endline's name, which stands above its box", () => {
    // Measured: the name ends up to 43px above the box.
    expect(px(value(phoneBody('[data-roadmap-layout="list"] .roadmap-object'), "margin-top")!, 360)).toBeGreaterThanOrEqual(48);
  });

  it("is all inside one media query for phones and touch, on the home page only, and sets no motion", () => {
    expect(phone.trim().startsWith(QUERY)).toBe(true);
    expect(phone.match(/@/g)).toHaveLength(1);
    // The query's own closing brace is the file's last.
    let depth = 0;
    const closes = [...phone].flatMap((c, i) => (c === "{" ? (depth++, []) : c === "}" && --depth === 0 ? [i] : []));
    expect(closes).toEqual([phone.trimEnd().length - 1]);
    for (const r of phoneRules) expect(r.selector.startsWith(HOME), r.selector).toBe(true);
    expect(phone).not.toMatch(/transition|animation|transform|translate|scale|opacity|perspective/);
    expect(base).toContain('@import "./site/home-phone.css";');
    expect(read("components", "site-layout.tsx")).toContain('data-home={pathname === "/" ? "" : undefined}');
  });

  it("leaves no small text in the markup without a phone rule", () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <Home />
        <SiteFooter home />
      </MemoryRouter>,
    );
    for (const name of ["climb-row-range", "climb-row-line", "cohort-source", "home-footer", "footer-ask", 'data-questions=""']) expect(html, name).toContain(name);
    // Every size below 16px written in the markup, by what enlarges it. A new one must be added to home-phone.css.
    const known = [
      /climb-row-(range|line)/, // the climb's rows
      /cohort-source/,
      /inline-flex cursor-pointer items-center justify-center/, // buttons
      /rounded-full border px-2 py-0\.5 text-\[10\.5px\]/, // the sample tags
      /truncate text-\[12px\]/, // the grid's title
      /max-w-\[64ch\] pb-6 text-\[15px\]/, // the answers
      /site-link text-\[13\.5px\]/, // the footer's links, words, headings and last row
      /text-on-dark/,
      /^mt-3 text-\[13\.5px\]$/,
      /tracking-\[-0\.02em\]/, // the wordmark: a logo
    ];
    const small = [...html.matchAll(/class="([^"]*text-\[(\d+(?:\.\d+)?)px\][^"]*)"/g)].filter((m) => Number(m[2]) < 16);
    expect(small.length).toBeGreaterThan(10);
    for (const m of small) expect(known.some((k) => k.test(m[1]!)), m[1]).toBe(true);
  });
});
