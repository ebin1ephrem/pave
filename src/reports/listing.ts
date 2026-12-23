// Search, filters and paging for the Profiles screen, kept pure so they can be tested without React
// or the database. All of it runs in the browser on lists that are already loaded.

export const PAGE_SIZES = [25, 50, 100] as const;
export type PageSize = (typeof PAGE_SIZES)[number];

const fold = (s: string) =>
  s
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

/** Case- and accent-insensitive "contains". An empty query matches everything. */
export function matches(query: string, ...fields: (string | null | undefined)[]): boolean {
  const q = fold(query);
  return !q || fields.some((f) => !!f && fold(f).includes(q));
}

export type ReportFilter = "has" | "none";
export type SubmissionFilter = "submitted" | "not_submitted";

export interface StartupRow {
  name: string;
  submitted: boolean;
  hasReport: boolean;
}

export interface StartupFilters {
  query: string;
  report: ReportFilter | null;
  submission: SubmissionFilter | null;
}

export function filterStartups<T extends StartupRow>(rows: readonly T[], f: StartupFilters): T[] {
  return rows.filter(
    (r) =>
      matches(f.query, r.name) &&
      (f.report === null || (f.report === "has") === r.hasReport) &&
      (f.submission === null || (f.submission === "submitted") === r.submitted),
  );
}

export interface Page<T> {
  items: T[];
  /** 1-based page actually shown: kept within range when the list shrinks. */
  page: number;
  pages: number;
  /** 1-based position of the first and last item shown; both 0 when the list is empty. */
  from: number;
  to: number;
  total: number;
}

export function paginate<T>(items: readonly T[], page: number, size: number): Page<T> {
  const total = items.length;
  const pages = Math.max(1, Math.ceil(total / size));
  const p = Math.min(Math.max(1, Math.floor(page) || 1), pages);
  const start = (p - 1) * size;
  const shown = items.slice(start, start + size);
  return { items: shown, page: p, pages, from: shown.length ? start + 1 : 0, to: start + shown.length, total };
}

/** "26–50 of 312", or "0 of 0". */
export function rangeLabel(p: Page<unknown>): string {
  return p.total ? `${p.from}–${p.to} of ${p.total}` : "0 of 0";
}

/**
 * Loads every row of a server list, one range at a time. It keeps going until the server's total
 * count is reached (or a range comes back empty), so a server that returns fewer rows per request
 * than asked for cannot make rows go silently missing. Without a total it stops at a short range.
 */
export async function pageThrough<T>(
  fetchRange: (from: number, to: number) => Promise<{ rows: T[]; total: number | null }>,
  size = 500,
  maxRanges = 1000,
): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; i < maxRanges; i++) {
    const { rows, total } = await fetchRange(out.length, out.length + size - 1);
    out.push(...rows);
    if (rows.length === 0) return out;
    if (total !== null ? out.length >= total : rows.length < size) return out;
  }
  throw new Error("Too many rows to load in one list. Narrow the list and try again.");
}
