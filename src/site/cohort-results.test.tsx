import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as cohort from "./cohort-results-content";
import { SHOW_COHORT_RESULTS, SHOW_STAGE_DETAIL, SITE } from "./config";
import * as stageDetail from "./stage-detail-content";

/** Every figure and sentence in the held-back module. */
const heldBack: string[] = [
  cohort.COHORT_EYEBROW,
  cohort.COHORT_TITLE,
  cohort.COHORT_LEDE_NAMED,
  cohort.COHORT_LEDE_UNNAMED,
  cohort.COHORT_SOURCE,
  ...cohort.COHORT_RESULTS.flatMap((r) => [r.value, r.label]).filter((t) => t !== "0"),
];

/** The home page rendered with the two flags set; the HTML and its top-level section tones in order. */
async function renderHome(flags: { cohort: boolean; stage?: boolean; dev?: boolean }) {
  vi.resetModules();
  vi.doMock("./config", async (orig) => ({
    ...(await orig<object>()),
    SHOW_COHORT_RESULTS: flags.cohort,
    SHOW_STAGE_DETAIL: flags.stage ?? false,
  }));
  vi.stubEnv("DEV", flags.dev ?? false);
  const Home = (await import("./pages/home")).default;
  const html = renderToStaticMarkup(
    <MemoryRouter>
      <Home />
    </MemoryRouter>,
  ).replaceAll("&#x27;", "'");
  // Every section, with the climb and the roadmap (which draw their own): grey ones carry bg-subtle in their own class list.
  const tones = [...html.matchAll(/<section\b[^>]*>/g)].map((m) => ((/ class="([^"]*)"/.exec(m[0])?.[1] ?? "").split(" ").includes("bg-subtle") ? "grey" : "white"));
  return { html, tones };
}

afterEach(() => {
  vi.doUnmock("./config");
  vi.unstubAllEnvs();
});

describe("SHOW_COHORT_RESULTS", () => {
  it("is on, with the program's written permission, as a plain constant the bundler can fold", () => {
    expect(SHOW_COHORT_RESULTS).toBe(true);
    expect(SITE.iptifNamed).toBe(true);
    expect(readFileSync(join(__dirname, "config.ts"), "utf8")).toMatch(/^export const SHOW_COHORT_RESULTS = (false|true);$/m);
  });

  it("only the home page imports the figures, and no other site file repeats them", () => {
    const files = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? files(join(dir, d.name)) : [join(dir, d.name)]));
    const site = files(__dirname).filter((f) => !/\.test\.tsx?$/.test(f) && !f.endsWith("cohort-results-content.ts"));
    const importers = site.filter((f) => readFileSync(f, "utf8").includes('from "@/site/cohort-results-content"'));
    expect(importers.map((f) => f.replace(__dirname, "").replaceAll("\\", "/"))).toEqual(["/pages/home.tsx"]);
    for (const f of site) {
      const src = readFileSync(f, "utf8");
      for (const text of ["2.61", "3.39", "31 of 54", "nine startups", "live cohort", "IPTIF EIR"]) expect(src.includes(text), `${f}: ${text}`).toBe(false);
    }
  });
});

describe("with the cohort results off (if the flag is ever set back)", () => {
  it("shows none of the figures or their copy, even in development", async () => {
    for (const dev of [false, true]) {
      const { html } = await renderHome({ cohort: false, dev });
      for (const text of heldBack) expect(html.includes(text), `"${text}"`).toBe(false);
    }
  });

  it("every section is white, with or without the method panel", async () => {
    for (const stage of [false, true]) {
      const { tones } = await renderHome({ cohort: false, stage });
      // Climb, problem, roadmap, (the method), audiences, questions.
      expect(tones).toEqual(Array(stage ? 6 : 5).fill("white"));
    }
  });
});

describe("the home page's sections", () => {
  it("are, in order: hero, climb, problem, roadmap, audiences, questions", async () => {
    const { html } = await renderHome({ cohort: false });
    const headings = [...html.matchAll(/<h([12])\b[^>]*>(.*?)<\/h\1>/g)].map((m) => m[2]!.replace(/<[^>]+>/g, ""));
    expect(headings).toEqual([
      "Know where every startup in your program stands. Prove how far it moved.",
      "Nine stages. Six dimensions.",
      "Programs collect plenty of data. Very little of it shows progress.",
      "From invitation to report in five steps.",
      "For the people who run and fund startup support.",
      "What programs ask first.",
    ]);
    // The stat strip and the program managers' block are gone.
    for (const text of ["dimensions assessed", "stages per dimension", "For program managers", "See what is proven", "Evidence gaps"]) expect(html, text).not.toContain(text);
  });

  it("has one h1, and no heading level is skipped", async () => {
    for (const cohort of [true, false]) {
      const { html } = await renderHome({ cohort });
      const levels = [...html.matchAll(/<h([1-6])[ >]/g)].map((m) => Number(m[1]));
      expect(levels.length).toBeGreaterThan(8);
      expect(levels[0]).toBe(1);
      expect(levels.filter((l) => l === 1)).toHaveLength(1);
      levels.forEach((l, i) => i && expect(l - levels[i - 1]!, `heading ${i + 1}`).toBeLessThanOrEqual(1));
    }
  });

  it("the audiences are four cards that link to their own places, and the questions one real list, once, under their own heading", async () => {
    const { html } = await renderHome({ cohort: false });
    const last = html.slice(html.lastIndexOf("<section"));
    const audiences = html.slice(html.lastIndexOf("<section", html.indexOf("For the people who run and fund startup support.")), html.lastIndexOf("<section"));
    expect([...audiences.matchAll(/href="\/who-its-for#(\w+)"/g)].map((m) => m[1])).toEqual(["incubators", "accelerators", "universities", "government"]);
    expect(last).not.toContain("/who-its-for");
    expect(last).toMatch(/<h2[^>]*>What programs ask first\.<\/h2>/);
    expect(last).toContain('href="/faq"');
    expect(html.match(/<details/g)).toHaveLength(3);
    for (const q of ["What if a founder has no evidence?", "Can a score go down?", "Is PAVE an investment rating?"]) {
      expect(html.split(q), q).toHaveLength(2);
      expect(last).toContain(q);
    }
  });

  it("every link leads to a public page, and every anchor to a section that page has", async () => {
    const { html } = await renderHome({ cohort: false });
    // The header, the footer and the closing band all live in the layout.
    const layout = readFileSync(join(__dirname, "components", "site-layout.tsx"), "utf8");
    const pages: Record<string, string> = { "/": "home", "/product": "product", "/framework": "framework", "/who-its-for": "who", "/pricing": "pricing", "/about": "about", "/demo": "demo", "/faq": "faq", "/privacy": "", "/privacy-request": "", "/terms": "", "/accessibility": "", "/sign-in": "" };
    const links = [...[...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1]!), ...[...layout.matchAll(/\bto(?:: |=)"([^"]+)"/g)].map((m) => m[1]!)];
    expect(links.length).toBeGreaterThan(20);
    for (const link of links) {
      const [path, anchor] = link.split("#") as [string, string?];
      expect(Object.keys(pages), link).toContain(path);
      if (anchor) expect(readFileSync(join(__dirname, "pages", `${pages[path]}.tsx`), "utf8"), link).toMatch(new RegExp(`(id="|id: ")${anchor}"`));
    }
  });
});

describe("with the cohort results on (now)", () => {
  it("shows the eyebrow, title, named lede, the source line exactly, and the four figures unchanged", async () => {
    const { html } = await renderHome({ cohort: true });
    for (const text of [cohort.COHORT_EYEBROW, cohort.COHORT_TITLE, cohort.COHORT_LEDE_NAMED]) expect(html).toContain(text);
    expect(html).not.toContain(cohort.COHORT_LEDE_UNNAMED);
    expect(cohort.COHORT_SOURCE).toBe("IPTIF EIR 2026 program, IIT Palakkad, nine startups, Benchmark to Endline.");
    expect(html).toContain(`>${cohort.COHORT_SOURCE}</p>`);
    expect(cohort.COHORT_RESULTS).toEqual([
      { value: "2.61 → 3.39", label: "Average stage across the cohort" },
      { value: "31 of 54", label: "Dimension scores advanced" },
      { value: "8 of 9", label: "Startups advanced on Customer, the largest move" },
      { value: "0", label: "Dimensions that declined for any startup" },
    ]);
    for (const r of cohort.COHORT_RESULTS) {
      expect(html).toContain(`>${r.label}</dt>`);
      expect(html).toContain(r.value);
    }
  });

  it("reveals no stage detail: SHOW_STAGE_DETAIL stays false and none of its text is on the page", async () => {
    expect(SHOW_STAGE_DETAIL).toBe(false);
    const { html } = await renderHome({ cohort: true, stage: false });
    expect(html).not.toContain(stageDetail.HOME_SCORING_LINE);
    for (const r of stageDetail.CHECKPOINT_RULES) expect(html).not.toContain(r.text);
  });

  it("has no pending-permission marker any more, and every section is white, in the same order", async () => {
    for (const dev of [true, false]) expect((await renderHome({ cohort: true, dev })).html).not.toContain("data-pending=");
    const { tones } = await renderHome({ cohort: true });
    // Today's order: climb, problem, roadmap (ending on the profile), in practice, audiences, questions.
    expect(tones).toEqual(Array(6).fill("white"));
    const { html, tones: withMethod } = await renderHome({ cohort: true, stage: true });
    expect(withMethod).toEqual(Array(7).fill("white"));
    // No background of any kind on a section: the layer of dots lies behind them.
    for (const [tag] of html.matchAll(/<section\b[^>]*>/g)) expect(tag).not.toMatch(/\bbg-/);
    const at = ["Nine stages. Six dimensions.", "Programs collect plenty of data.", "From invitation to report in five steps.", cohort.COHORT_TITLE, "For the people who run and fund startup support."].map((h) => html.indexOf(h));
    expect(at.every((n, i) => n > (at[i - 1] ?? -1)), at.join(" ")).toBe(true);
  });
});
