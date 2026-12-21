import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { findBannedTerms, parseBannedTerms } from "../../framework/schema";
import { assertPdf } from "./bulk";
import type { Meta } from "./pdf";
import { SAMPLE_CODE, SAMPLE_GENERATED_AT, SAMPLE_PROGRAM, SAMPLE_STARTUP, sampleProfile } from "./sample-profile";

// Records every piece of text the renderer draws, with its page, so the footers can be checked:
// the PDF bytes themselves are compressed and use embedded fonts, so they cannot be searched.
// Each record also keeps the baseline, the left edge and the width, so overlaps can be checked.
const drawn = vi.hoisted(() => [] as { page: number; text: string; x: number; y: number; width: number }[]);
vi.mock("jspdf", async (importOriginal) => {
  const real = await importOriginal<typeof import("jspdf")>();
  class Recording extends real.jsPDF {
    constructor(...args: ConstructorParameters<typeof real.jsPDF>) {
      super(...args);
      const text = this.text.bind(this);
      this.text = ((value: string | string[], ...rest: unknown[]) => {
        const page = this.getCurrentPageInfo().pageNumber;
        const [x, y, opts] = rest as [number, number, { align?: string } | undefined];
        for (const t of Array.isArray(value) ? value : [value]) {
          const width = this.getTextWidth(String(t));
          const left = opts?.align === "right" ? x - width : opts?.align === "center" ? x - width / 2 : x;
          drawn.push({ page, text: String(t), x: left, y, width });
        }
        return (text as (...a: unknown[]) => unknown)(value, ...rest);
      }) as typeof this.text;
    }
  }
  return { ...real, jsPDF: Recording, default: Recording };
});

beforeAll(() => {
  vi.stubGlobal("fetch", async (url: string) => new Response(readFileSync(join(__dirname, "..", "..", url.replace(/^\//, "")))));
});
beforeEach(() => {
  drawn.length = 0;
});

const pdf = () => import("./pdf");
const meta = (sample: boolean): Meta => ({ code: SAMPLE_CODE, generatedAt: SAMPLE_GENERATED_AT, frameworkVersion: "1.1", sample });

/** Pages the renderer drew on, and the footer line on each. */
function footersByPage(): Map<number, string> {
  const out = new Map<number, string>();
  for (const d of drawn) if (/ · Page \d+ of \d+$/.test(d.text)) out.set(d.page, d.text);
  return out;
}

describe("the sample profile PDF", () => {
  it("prints Sample data in the footer of every page", async () => {
    const { renderStartupProfile, SAMPLE_LABEL } = await pdf();
    const blob = await renderStartupProfile(sampleProfile(), meta(true));
    await assertPdf(blob);
    const pages = new Set(drawn.map((d) => d.page));
    const footers = footersByPage();
    expect(pages.size).toBeGreaterThanOrEqual(3);
    expect([...footers.keys()].sort()).toEqual([...pages].sort());
    for (const line of footers.values()) {
      expect(line.startsWith(`${SAMPLE_LABEL} · VPAF 1.1 · Report ${SAMPLE_CODE} · Generated 1 December 2026 · Page `)).toBe(true);
    }
  });

  it("leaves Sample data off a normal profile", async () => {
    const { renderStartupProfile, SAMPLE_LABEL } = await pdf();
    await renderStartupProfile(sampleProfile(), meta(false));
    expect(footersByPage().size).toBeGreaterThan(0);
    expect(drawn.some((d) => d.text.includes(SAMPLE_LABEL))).toBe(false);
  });

  it("prints the confidential line in the footer of every page of the sample and of a normal profile", async () => {
    const { renderStartupProfile, CONFIDENTIAL_LINE } = await pdf();
    expect(CONFIDENTIAL_LINE).toBe("Confidential · Venture Progression Assessment Framework · © 2026 Merstra Foundation");
    for (const sample of [true, false]) {
      drawn.length = 0;
      await renderStartupProfile(sampleProfile(), meta(sample));
      const pages = new Set(drawn.map((d) => d.page));
      const withLine = new Set(drawn.filter((d) => d.text === CONFIDENTIAL_LINE).map((d) => d.page));
      expect([...withLine].sort()).toEqual([...pages].sort());
      expect(drawn.filter((d) => d.text === CONFIDENTIAL_LINE)).toHaveLength(pages.size);
    }
  });

  it("the longest footer (sample, long code, version and date) fits on the first line, with the confidential line alone on the second, below all content", async () => {
    const { renderStartupProfile, CONFIDENTIAL_LINE, SAMPLE_LABEL } = await pdf();
    const longest: Meta = { code: "VPP-2026-AAAAAA", generatedAt: new Date("2026-09-30T00:00:00Z"), frameworkVersion: "10.10", sample: true };
    await renderStartupProfile(sampleProfile(), longest);
    const PAGE_H = 297;
    const RULE = PAGE_H - 13;
    const pages = new Set(drawn.map((d) => d.page));
    for (const page of pages) {
      const on = drawn.filter((d) => d.page === page);
      const report = on.filter((d) => d.text.startsWith(`${SAMPLE_LABEL} · `));
      expect(report).toHaveLength(1);
      expect(report[0]!.text).toMatch(/ · Page \d+ of \d+$/);
      const leftBlock = on.filter((d) => d.text === CONFIDENTIAL_LINE);
      expect(leftBlock).toHaveLength(1);
      // The report line is on the first footer line, the confidential line on the second.
      expect(report[0]!.y).toBeLessThan(leftBlock[0]!.y);
      // Both fit inside the margins, with room to spare for two more page-number digits.
      expect(report[0]!.x).toBeGreaterThan(18 + 4);
      expect(report[0]!.x + report[0]!.width).toBeLessThanOrEqual(210 - 18 + 0.01);
      expect(leftBlock[0]!.x).toBeCloseTo(18);
      expect(leftBlock[0]!.x + leftBlock[0]!.width).toBeLessThanOrEqual(210 - 18);
      // Nothing else is drawn on the confidential line's baseline.
      expect(on.filter((d) => d.y === leftBlock[0]!.y)).toHaveLength(1);
      // Footer text sits below the rule and inside the page; everything else stays above the rule.
      for (const d of [...report, ...leftBlock]) expect(d.y > RULE && d.y < PAGE_H - 4).toBe(true);
      for (const d of on.filter((x) => !report.includes(x) && !leftBlock.includes(x))) expect(d.y).toBeLessThan(RULE);
    }
  });

  it("wraps a report line too long for one line onto the second line, right-aligned, without touching the confidential line", async () => {
    const { renderStartupProfile, CONFIDENTIAL_LINE } = await pdf();
    await renderStartupProfile(sampleProfile(), { ...meta(true), code: "X".repeat(60) + " " + "Y".repeat(60) });
    const page1 = drawn.filter((d) => d.page === 1 && d.y > 297 - 13);
    const left = page1.filter((d) => d.text === CONFIDENTIAL_LINE);
    const right = page1.filter((d) => !left.includes(d));
    expect(left).toHaveLength(1);
    expect(right).toHaveLength(2);
    const [first, second] = [...right].sort((a, b) => a.y - b.y);
    expect(first!.y).toBeLessThan(left[0]!.y);
    expect(second!.y).toBe(left[0]!.y);
    expect(second!.x).toBeGreaterThanOrEqual(left[0]!.x + left[0]!.width + 6 - 0.01);
    for (const r of right) expect(r.x + r.width).toBeLessThanOrEqual(210 - 18 + 0.01);
  });

  it("footerText is unchanged when the flag is not set", async () => {
    const { footerText } = await pdf();
    const { sample: _, ...normal } = meta(false);
    expect(footerText(normal, 2, 5)).toBe("VPAF 1.1 · Report SAMPLE-1 · Generated 1 December 2026 · Page 2 of 5");
    expect(footerText(meta(true), 2, 5)).toBe("Sample data · VPAF 1.1 · Report SAMPLE-1 · Generated 1 December 2026 · Page 2 of 5");
  });
});

describe("the sample profile's content", () => {
  const p = sampleProfile();

  it("is a fictional startup in a fictional program, at Endline with the change since Benchmark", () => {
    expect(p.startup).toBe(SAMPLE_STARTUP);
    expect(p.program).toBe(SAMPLE_PROGRAM);
    expect(p.tenant).toBeNull();
    expect(p.checkpoint).toBe("Endline");
    expect(p.delta).not.toBeNull();
  });

  it("has stable scores", () => {
    expect(p.dimensions.map((d) => [d.name, d.stage, d.band, d.confidence, d.adjusted])).toEqual([
      ["Customer", 3, "Explore", "High", false],
      ["Product", 4, "Validate", "Low", false],
      ["Business Model", 3, "Explore", "High", false],
      ["Moat", 2, "Explore", "High", false],
      ["Team", 3, "Explore", "Low", false],
      ["Capital", 3, "Explore", "High", false],
    ]);
    expect(p.average).toBe(3);
    expect(p.bottleneck).toBe("Moat");
    expect(p.delta).toEqual([
      { name: "Customer", from: 2, to: 3, change: 1 },
      { name: "Product", from: 2, to: 4, change: 2 },
      { name: "Business Model", from: 2, to: 3, change: 1 },
      { name: "Moat", from: 1, to: 2, change: 1 },
      { name: "Team", from: 1, to: 3, change: 2 },
      { name: "Capital", from: 2, to: 3, change: 1 },
    ]);
  });

  it("every dimension has the app's own rationale, evidence and next actions", () => {
    for (const d of p.dimensions) {
      expect(d.rationale.length).toBeGreaterThan(0);
      expect(d.nextActions.length).toBeGreaterThanOrEqual(3);
    }
  });

  it("passes the banned-term check", () => {
    const banned = parseBannedTerms(readFileSync(join(__dirname, "..", "..", "framework", "banned-terms.txt"), "utf8"));
    expect(banned.length).toBeGreaterThan(0);
    expect(findBannedTerms(p, banned)).toEqual([]);
  });

  it("follows the framework wording rules: stages are numbers only, never levels", () => {
    const text = JSON.stringify(p);
    expect(text).not.toMatch(/\blevels?\b/i);
    for (const m of text.matchAll(/\bStage\b(.{0,3})/g)) expect(m[1]).toMatch(/^ \d/);
  });
});
