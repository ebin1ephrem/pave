import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as cohort from "./cohort-results-content";
import { SHOW_COHORT_RESULTS } from "./config";

/** Every figure and sentence in the held-back module. */
const heldBack: string[] = [
  cohort.COHORT_EYEBROW,
  cohort.COHORT_TITLE,
  cohort.COHORT_LEDE_NAMED,
  cohort.COHORT_LEDE_UNNAMED,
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
  it("is off until the program's written permission, as a plain constant the bundler can fold", () => {
    expect(SHOW_COHORT_RESULTS).toBe(false);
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

describe("with the cohort results off (now)", () => {
  it("shows none of the figures or their copy, even in development", async () => {
    for (const dev of [false, true]) {
      const { html } = await renderHome({ cohort: false, dev });
      for (const text of heldBack) expect(html.includes(text), `"${text}"`).toBe(false);
      expect(html).not.toContain(cohort.COHORT_PERMISSION_NOTE);
    }
  });

  it("leaves no gap: the section backgrounds still alternate, with or without the method panel", async () => {
    for (const stage of [false, true]) {
      const { tones } = await renderHome({ cohort: false, stage });
      expect(alternates(tones), tones.join(" ")).toBe(true);
      // The roadmap (in place of the two blocks it replaced, and now of the profile section too) draws its own
      // section with a top rule, as the climb does.
      expect(tones.length).toBe(stage ? 6 : 5);
    }
  });
});

describe("with the cohort results on", () => {
  it("shows the section exactly as before: eyebrow, title, unnamed lede and all four figures", async () => {
    const { html } = await renderHome({ cohort: true });
    for (const text of [cohort.COHORT_EYEBROW, cohort.COHORT_TITLE, cohort.COHORT_LEDE_UNNAMED]) expect(html).toContain(text);
    expect(html).not.toContain(cohort.COHORT_LEDE_NAMED);
    for (const r of cohort.COHORT_RESULTS) {
      expect(html).toContain(`>${r.label}</dt>`);
      expect(html).toContain(r.value);
    }
  });

  it("keeps the pending-permission marker in development, and the section backgrounds alternating", async () => {
    expect((await renderHome({ cohort: true, dev: true })).html).toContain(`data-pending="${cohort.COHORT_PERMISSION_NOTE}"`);
    expect((await renderHome({ cohort: true, dev: false })).html).not.toContain("data-pending=");
    const { tones } = await renderHome({ cohort: true });
    // Today's order: problem, (the roadmap, its own section, ending on the profile), framework, evidence, in practice,
    // audiences, questions.
    expect(tones).toEqual(["white", "grey", "white", "grey", "white", "grey"]);
    expect(alternates((await renderHome({ cohort: true, stage: true })).tones)).toBe(true);
  });
});
