import { describe, expect, it } from "vitest";
import { filterStartups, matches, pageThrough, paginate, rangeLabel, type StartupRow } from "./listing";
import { groupReports, type Versioned } from "./versions";

describe("matches", () => {
  it("is case- and accent-insensitive and ignores extra spaces", () => {
    expect(matches("agro", "AgroLink Foods")).toBe(true);
    expect(matches("cafe  verde", "Café Verde")).toBe(true);
    expect(matches("zzz", "AgroLink")).toBe(false);
    expect(matches("  ", "anything")).toBe(true);
    expect(matches("vpp-2026", null, "VPP-2026-ABCDEF")).toBe(true);
  });
});

describe("filterStartups", () => {
  const rows: StartupRow[] = [
    { name: "Alpha", submitted: true, hasReport: true },
    { name: "Beta", submitted: true, hasReport: false },
    { name: "Gamma", submitted: false, hasReport: false },
  ];
  it("combines search, report and submission filters", () => {
    expect(filterStartups(rows, { query: "", report: null, submission: null })).toHaveLength(3);
    expect(filterStartups(rows, { query: "", report: "has", submission: null }).map((r) => r.name)).toEqual(["Alpha"]);
    expect(filterStartups(rows, { query: "", report: "none", submission: null }).map((r) => r.name)).toEqual(["Beta", "Gamma"]);
    expect(filterStartups(rows, { query: "", report: "none", submission: "submitted" }).map((r) => r.name)).toEqual(["Beta"]);
    expect(filterStartups(rows, { query: "a", report: null, submission: "not_submitted" }).map((r) => r.name)).toEqual(["Gamma"]);
  });
});

describe("paginate", () => {
  const items = Array.from({ length: 312 }, (_, i) => i + 1);
  it("pages and labels n–m of N", () => {
    const p = paginate(items, 2, 25);
    expect(p.items[0]).toBe(26);
    expect(rangeLabel(p)).toBe("26–50 of 312");
    expect(paginate(items, 13, 25)).toMatchObject({ from: 301, to: 312, pages: 13 });
    expect(paginate(items, 1, 100).pages).toBe(4);
  });
  it("keeps the page within range when the list shrinks", () => {
    expect(paginate(items.slice(0, 30), 9, 25)).toMatchObject({ page: 2, from: 26, to: 30 });
    expect(paginate(items, 0, 25).page).toBe(1);
  });
  it("labels an empty list", () => {
    const p = paginate([], 3, 25);
    expect(p).toMatchObject({ page: 1, pages: 1, from: 0, to: 0, total: 0 });
    expect(rangeLabel(p)).toBe("0 of 0");
  });
});

describe("pageThrough: 300 startups × 3 versions", () => {
  const rows: Versioned[] = Array.from({ length: 300 }, (_, s) =>
    [0, 1, 2].map((v) => ({
      id: `r-${s}-${v}`, code: `VPP-2026-${String(s).padStart(3, "0")}${v}`, kind: "startup" as const, enrollment_id: `e${s}`,
      generated_at: new Date(Date.UTC(2026, 10, 1 + v, 0, s)).toISOString(),
    })),
  ).flat();
  /** A server that returns at most `cap` rows per request, whatever range is asked for. */
  const server = (cap: number, withTotal = true) => {
    const calls: [number, number][] = [];
    const fetch = async (from: number, to: number) => {
      calls.push([from, to]);
      return { rows: rows.slice(from, Math.min(to + 1, from + cap)), total: withTotal ? rows.length : null };
    };
    return { fetch, calls };
  };

  it("loads all 900 reports in 500-row ranges, where a single request would have stopped at 500", async () => {
    const s = server(1000);
    const all = await pageThrough(s.fetch, 500);
    expect(all).toHaveLength(900);
    expect(s.calls).toEqual([[0, 499], [500, 999]]);
    const groups = groupReports(all);
    expect(groups).toHaveLength(300);
    expect(groups.every((g) => g.earlier.length === 2)).toBe(true);
  });

  it("still loads all 900 when the server returns fewer rows per request than asked for", async () => {
    const s = server(100);
    expect(await pageThrough(s.fetch, 500)).toHaveLength(900);
    expect(s.calls).toHaveLength(9);
  });

  it("without a total, stops at the first short range", async () => {
    const s = server(1000, false);
    expect(await pageThrough(s.fetch, 450)).toHaveLength(900);
    expect(s.calls).toEqual([[0, 449], [450, 899], [900, 1349]]);
  });

  it("stops on an empty range and never loops forever", async () => {
    expect(await pageThrough(async () => ({ rows: [], total: 5 }))).toEqual([]);
    await expect(pageThrough(async () => ({ rows: [1], total: null }), 1, 3)).rejects.toThrow(/Too many rows/);
  });
});
