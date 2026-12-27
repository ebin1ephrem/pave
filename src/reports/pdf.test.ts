import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it, vi } from "vitest";
import type { Checkpoint } from "@/founder/api";
import { computeEnrollment } from "@/manager/compute";
import type { StartupResult } from "@/manager/results";
import { assertPdf } from "./bulk";
import { cohortSummary, startupProfile, type StartupProfile } from "./content";
import type { Meta } from "./pdf";

// Records the text the renderer draws, with its page: the PDF bytes are compressed, so footers are
// checked through this.
const drawn = vi.hoisted(() => [] as { page: number; text: string }[]);
vi.mock("jspdf", async (importOriginal) => {
  const real = await importOriginal<typeof import("jspdf")>();
  class Recording extends real.jsPDF {
    constructor(...args: ConstructorParameters<typeof real.jsPDF>) {
      super(...args);
      const text = this.text.bind(this);
      this.text = ((value: string | string[], ...rest: unknown[]) => {
        const page = this.getCurrentPageInfo().pageNumber;
        for (const t of Array.isArray(value) ? value : [value]) drawn.push({ page, text: String(t) });
        return (text as (...a: unknown[]) => unknown)(value, ...rest);
      }) as typeof this.text;
    }
  }
  return { ...real, jsPDF: Recording, default: Recording };
});

// Draws real PDFs with jsPDF in Node. Fonts are read from disk in place of fetch.
beforeAll(() => {
  vi.stubGlobal("fetch", async (url: string) => new Response(readFileSync(join(__dirname, "..", "..", url.replace(/^\//, "")))));
});
const pdf = () => import("./pdf");

const LONG_NAME =
  "Rehearsal venture 05 Integrated Smallholder Cold-Chain, Traceability and Post-Harvest Loss Reduction Cooperative Services Private Limited (Pilot Phase Two)";
const meta = (logo: Meta["logo"] = null): Meta => ({ code: "VPP-2026-AAAAAA", generatedAt: new Date("2026-12-14T00:00:00Z"), frameworkVersion: "1.1", logo });

const cp: Checkpoint = { id: "cp-benchmark", type: "benchmark", status: "submitted", submitted_at: "2026-11-01T09:00:00Z" };
const result = (name: string): StartupResult => ({
  ...computeEnrollment({ checkpoints: [cp], data: { "cp-benchmark": { responses: [], evidence: [] } }, scores: [], overrides: [] }),
  enrollmentId: `e-${name}`, startupId: `s-${name}`, name, sector: null, programId: "p", programName: "Rehearsal cohort (placeholder)",
  tenantId: "t", tenantName: "Rehearsal incubator (placeholder)", enrollmentStatus: "active", checkpointSetup: "full",
});
/** No answers and no evidence: every list in the profile is empty or generated. Plan data missing (null). */
const bare = (name = "Bare venture"): StartupProfile => startupProfile(result(name), "benchmark", null);

const longText = "A long free-text note written to test wrapping across several lines and pages. ".repeat(8);
const heavy = (name: string): StartupProfile => {
  const p = bare(name);
  return {
    ...p,
    dimensions: p.dimensions.map((d) => ({
      ...d, stage: 5, band: "Validate",
      rationale: [longText, longText],
      reliedOn: Array.from({ length: 8 }, (_, i) => `Evidence item ${i + 1}, accepted`),
      missing: Array.from({ length: 6 }, () => longText),
      nextActions: Array.from({ length: 4 }, () => longText),
    })),
  };
};
const emptyLists = (): StartupProfile => {
  const p = bare();
  return { ...p, dimensions: p.dimensions.map((d) => ({ ...d, rationale: [], reliedOn: [], missing: [], nextActions: [] })) };
};

describe("renderStartupProfile edge cases produce a valid PDF", () => {
  it("no evidence, no answers and no plan", async () => {
    await assertPdf(await (await pdf()).renderStartupProfile(bare(), meta()));
  });
  it("completely empty lists", async () => {
    await assertPdf(await (await pdf()).renderStartupProfile(emptyLists(), meta()));
  });
  it("a very long startup name", async () => {
    await assertPdf(await (await pdf()).renderStartupProfile(bare(LONG_NAME.repeat(3)), meta()));
  });
  it("long free text everywhere", async () => {
    await assertPdf(await (await pdf()).renderStartupProfile(heavy(LONG_NAME), meta()));
  });
  it("a broken or zero-sized logo is left off rather than failing the report", async () => {
    const { renderStartupProfile, renderCohortSummary } = await pdf();
    const broken = { dataUrl: "data:image/png;base64,AAAA", format: "PNG" as const, width: 100, height: 40 };
    await assertPdf(await renderStartupProfile(bare(), meta(broken)));
    await assertPdf(await renderStartupProfile(bare(), meta({ ...broken, width: 0, height: 0 })));
    const c = cohortSummary([result("A"), result(LONG_NAME)], "benchmark", LONG_NAME, null);
    await assertPdf(await renderCohortSummary(c, meta(broken)));
  });
});

describe("cohort size", () => {
  it("renders 40 profiles one after another and a 40-row cohort summary", async () => {
    const { renderStartupProfile, renderCohortSummary } = await pdf();
    await renderStartupProfile(bare(), meta()); // load fonts once, as the app does
    const start = performance.now();
    let bytes = 0;
    for (let i = 1; i <= 40; i++) {
      const p = i % 3 === 0 ? heavy(i % 12 === 0 ? LONG_NAME : `Rehearsal venture ${i}`) : bare(`Rehearsal venture ${i}`);
      const blob = await renderStartupProfile(p, meta());
      await assertPdf(blob);
      bytes += blob.size;
    }
    const profilesMs = performance.now() - start;
    const summary = await renderCohortSummary(
      cohortSummary(Array.from({ length: 40 }, (_, i) => result(i === 4 ? LONG_NAME : `Rehearsal venture ${i + 1}`)), "benchmark", "Rehearsal cohort (placeholder)", null),
      meta(),
    );
    await assertPdf(summary);
    console.info(`40 profiles rendered in ${(profilesMs / 1000).toFixed(1)} s (${Math.round(profilesMs / 40)} ms each, ${Math.round(bytes / 1024)} KB total); rendering only, no upload.`);
    expect(profilesMs).toBeLessThan(120_000);
  }, 180_000);
});

describe("hexagon chart on page 2", () => {
  const withStages = (stages: number[]): StartupProfile => {
    const p = bare();
    return { ...p, dimensions: p.dimensions.map((d, i) => ({ ...d, stage: stages[i]! })) };
  };
  const pages = async (blob: Blob) => (Buffer.from(await blob.arrayBuffer()).toString("latin1").match(/\/Type \/Page\b(?!s)/g) ?? []).length;
  const text = async (blob: Blob) => Buffer.from(await blob.arrayBuffer()).toString("latin1");

  it("fits below the bars, so low, mixed and high profiles keep 5 pages", async () => {
    const { renderStartupProfile } = await pdf();
    for (const stages of [[1, 1, 1, 1, 1, 1], [1, 2, 1, 2, 1, 2], [1, 4, 3, 2, 1, 2], [9, 7, 8, 9, 7, 8]]) {
      const blob = await renderStartupProfile(withStages(stages), meta());
      await assertPdf(blob);
      expect(await pages(blob)).toBe(5);
    }
  });

  it("is skipped, without failing the report, when a stage is missing or outside 1 to 9", async () => {
    const { renderStartupProfile } = await pdf();
    for (const stages of [[0, 2, 3, 4, 5, 6], [1, 2, 3, 4, 5, 10], [1, 2, 3.5, 4, 5, 6]]) {
      const blob = await renderStartupProfile(withStages(stages), meta());
      await assertPdf(blob);
      expect(await pages(blob)).toBe(5);
      expect(await text(blob)).not.toMatch(/\/ca 0\.55/); // no chart drawn
    }
    const p = bare();
    await assertPdf(await renderStartupProfile({ ...p, dimensions: p.dimensions.slice(0, 5) }, meta()));
  });

  it("uses a soft fill: one extra transparency state, reset afterwards", async () => {
    const { renderStartupProfile } = await pdf();
    const body = await text(await renderStartupProfile(withStages([1, 4, 3, 2, 1, 2]), meta()));
    expect(body).toMatch(/\/ca 0\.55/);
    expect(body).toMatch(/\/ca 1\b/);
  });
});

describe("the footer names the framework version (docs/version-retention-spec.md section 3)", () => {
  // The PDF bytes are compressed, so the footer is checked through the text the renderer draws.
  it("prints VPAF and the version on every page, beside the report ID", async () => {
    const { footerText } = await pdf();
    expect(footerText(meta(), 1, 3)).toBe("VPAF 1.1 · Report VPP-2026-AAAAAA · Generated 14 December 2026 · Page 1 of 3");
    expect(footerText({ ...meta(), frameworkVersion: "1" }, 2, 2)).toMatch(/^VPAF 1 · Report /);
  });

  it("prints the confidential line on every page of a profile and of a cohort summary, and never Sample data", async () => {
    const { renderStartupProfile, renderCohortSummary, CONFIDENTIAL_LINE, SAMPLE_LABEL } = await pdf();
    const render = [
      () => renderStartupProfile(heavy("Confidential venture"), meta()),
      () => renderCohortSummary(cohortSummary([result("A"), result("B")], "benchmark", "Rehearsal cohort (placeholder)", null), meta()),
    ];
    for (const draw of render) {
      drawn.length = 0;
      await assertPdf(await draw());
      const pages = new Set(drawn.map((d) => d.page));
      expect(pages.size).toBeGreaterThanOrEqual(1);
      expect(new Set(drawn.filter((d) => d.text === CONFIDENTIAL_LINE).map((d) => d.page))).toEqual(pages);
      expect(drawn.some((d) => d.text.includes(SAMPLE_LABEL))).toBe(false);
    }
  });
});
