// Groups stored reports so each startup shows its newest report, with older versions kept beside it.
// Pure: nothing is deleted or hidden here, so every report ID stays listed and downloadable.

export interface Versioned {
  id: string;
  code: string;
  kind: "startup" | "cohort";
  enrollment_id: string | null;
  generated_at: string;
}

export interface ReportGroup<T extends Versioned> {
  /** The enrollment id, or "cohort" for cohort summaries. */
  key: string;
  latest: T;
  /** Older versions, newest first. */
  earlier: T[];
}

const newestFirst = <T extends Versioned>(a: T, b: T) =>
  Date.parse(b.generated_at) - Date.parse(a.generated_at) || b.code.localeCompare(a.code);

/**
 * One group per startup (and one for cohort summaries), for reports of a single checkpoint. Groups
 * are ordered by their latest report, newest first.
 */
export function groupReports<T extends Versioned>(reports: readonly T[]): ReportGroup<T>[] {
  const byKey = new Map<string, T[]>();
  for (const r of reports) {
    const key = r.kind === "cohort" || !r.enrollment_id ? "cohort" : r.enrollment_id;
    byKey.set(key, [...(byKey.get(key) ?? []), r]);
  }
  return [...byKey.entries()]
    .map(([key, list]) => {
      const [latest, ...earlier] = [...list].sort(newestFirst);
      return { key, latest: latest!, earlier };
    })
    .sort((a, b) => newestFirst(a.latest, b.latest));
}
