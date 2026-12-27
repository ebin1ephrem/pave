import { describe, expect, it } from "vitest";
import { groupReports, type Versioned } from "./versions";

const r = (code: string, enrollment: string | null, at: string, kind: Versioned["kind"] = enrollment ? "startup" : "cohort"): Versioned => ({
  id: `id-${code}`, code, kind, enrollment_id: enrollment, generated_at: at,
});

describe("groupReports", () => {
  it("shows the newest report per startup and keeps older ones as earlier versions, newest first", () => {
    const groups = groupReports([
      r("A1", "e1", "2026-12-01T09:00:00Z"),
      r("A3", "e1", "2026-12-03T09:00:00Z"),
      r("A2", "e1", "2026-12-02T09:00:00Z"),
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0]!.latest.code).toBe("A3");
    expect(groups[0]!.earlier.map((x) => x.code)).toEqual(["A2", "A1"]);
  });

  it("does not depend on the order the reports arrive in", () => {
    const list = [r("A1", "e1", "2026-12-01T09:00:00Z"), r("A2", "e1", "2026-12-02T09:00:00Z")];
    expect(groupReports(list)).toEqual(groupReports([...list].reverse()));
  });

  it("keeps startups apart and orders groups by their latest report", () => {
    const groups = groupReports([
      r("A1", "e1", "2026-12-01T09:00:00Z"),
      r("B1", "e2", "2026-12-05T09:00:00Z"),
      r("A2", "e1", "2026-12-04T09:00:00Z"),
    ]);
    expect(groups.map((g) => [g.key, g.latest.code, g.earlier.length])).toEqual([["e2", "B1", 0], ["e1", "A2", 1]]);
  });

  it("groups cohort summaries together", () => {
    const groups = groupReports([r("C1", null, "2026-12-01T09:00:00Z"), r("C2", null, "2026-12-02T09:00:00Z"), r("A1", "e1", "2026-11-30T09:00:00Z")]);
    expect(groups[0]).toMatchObject({ key: "cohort", latest: { code: "C2" } });
    expect(groups[0]!.earlier.map((x) => x.code)).toEqual(["C1"]);
  });

  it("never drops a report: every id appears exactly once", () => {
    const list = Array.from({ length: 30 }, (_, i) => r(`R${i}`, `e${i % 4}`, new Date(Date.UTC(2026, 11, 1 + (i % 9), i)).toISOString()));
    const ids = groupReports(list).flatMap((g) => [g.latest, ...g.earlier].map((x) => x.id));
    expect(ids.sort()).toEqual(list.map((x) => x.id).sort());
  });

  it("breaks a tie on the same timestamp by report code, so the result is stable", () => {
    const groups = groupReports([r("AAA", "e1", "2026-12-01T09:00:00Z"), r("BBB", "e1", "2026-12-01T09:00:00Z")]);
    expect(groups[0]!.latest.code).toBe("BBB");
  });

  it("returns nothing for no reports", () => {
    expect(groupReports([])).toEqual([]);
  });
});
