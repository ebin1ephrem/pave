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
  // Sections rendered by <Section>: grey ones carry bg-subtle in their own class list.
  const tones = [...html.matchAll(/<section(?: id="[^"]*")? class="([^"]*)"/g)].map((m) => (m[1]!.split(" ").includes("bg-subtle") ? "grey" : "white"));
  return { html, tones };
}

const alternates = (tones: string[]) => tones.every((t, i) => i === 0 || t !== tones[i - 1]);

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

  it("leaves no gap: the section backgrounds still alternate, with or without the method panel", async () => {
    for (const stage of [false, true]) {
      const { tones } = await renderHome({ cohort: false, stage });
      expect(alternates(tones), tones.join(" ")).toBe(true);
      expect(tones.length).toBe(stage ? 9 : 8);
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

  it("has no pending-permission marker any more, and keeps the grey band between the report and the audiences", async () => {
    for (const dev of [true, false]) expect((await renderHome({ cohort: true, dev })).html).not.toContain("data-pending=");
    const { tones } = await renderHome({ cohort: true });
    // Today's order: problem, product, steps, framework, evidence, report, in practice, audiences, questions.
    expect(tones).toEqual(["white", "grey", "white", "grey", "white", "grey", "grey", "white", "grey"]);
    expect(alternates((await renderHome({ cohort: true, stage: true })).tones)).toBe(true);
  });
});
