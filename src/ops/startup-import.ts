// Bulk startup upload for program managers: the CSV template, reading a file, and one status per row.
// No React and no network here, so every rule can be tested. Nothing is created until the manager
// confirms; the server checks every address again when founders are linked.

import { checkEmail } from "../../supabase/functions/_shared/email-check";
import { parseCsv, toCsv } from "@/lib/csv";

export const IMPORT_COLUMNS = ["startup_name", "founder_name", "founder_email", "sector", "website", "founded_year"] as const;
export type ImportColumn = (typeof IMPORT_COLUMNS)[number];
/** The columns a row cannot do without. */
export const REQUIRED_COLUMNS: readonly ImportColumn[] = ["startup_name", "founder_email"];
export const MAX_IMPORT_ROWS = 200;
export const MAX_IMPORT_BYTES = 1024 * 1024;
const MAX_TEXT = 200;

/** The template managers download: the header and one sample row on a reserved address. */
export const IMPORT_TEMPLATE_ROWS: (string | number)[][] = [
  [...IMPORT_COLUMNS],
  ["Example Labs", "Asha Example", "founder@example.org", "agritech", "https://example.org", 2024],
];
export const IMPORT_TEMPLATE = toCsv(IMPORT_TEMPLATE_ROWS);

/**
 * Refuses a file that is not CSV before reading it. A saved .xlsx is a zip archive, which starts
 * with "PK"; its text would read as one garbled column.
 */
export function notCsvReason(fileName: string, firstBytes: string): string | null {
  if (!/\.csv$/i.test(fileName.trim()) || firstBytes.startsWith("PK")) {
    return "Only CSV files can be read. Save your spreadsheet as CSV first (File > Save As > CSV), then upload that file.";
  }
  return null;
}

export interface ImportRow {
  /** Line in the file, counting the header as line 1. */
  line: number;
  startup_name: string;
  founder_name: string;
  founder_email: string;
  sector: string;
  website: string;
  founded_year: string;
  /** The manager chose to leave this row out. */
  skip: boolean;
}

export type RowStatus = "ok" | "duplicate" | "invalid_email" | "missing_field" | "invalid_value" | "skipped";

export interface CheckedRow extends ImportRow {
  status: RowStatus;
  detail: string;
}

export const STATUS_LABEL: Record<RowStatus, string> = {
  ok: "OK",
  duplicate: "Duplicate",
  invalid_email: "Invalid email",
  missing_field: "Missing field",
  invalid_value: "Invalid value",
  skipped: "Skipped",
};

const LABEL: Record<ImportColumn, string> = {
  startup_name: "startup name",
  founder_name: "founder name",
  founder_email: "founder email",
  sector: "sector",
  website: "website",
  founded_year: "founded year",
};

/**
 * Reads an uploaded file. Columns are matched by header name, in any order; unknown columns are
 * ignored. A file-level problem (no header, no rows, too many rows) comes back as `error`.
 */
export function readImportCsv(text: string): { rows: ImportRow[]; error: string | null } {
  const table = parseCsv(text);
  if (!table.length) return { rows: [], error: "The file is empty." };
  const header = table[0]!.map((h) => h.trim().toLowerCase());
  const missing = REQUIRED_COLUMNS.filter((c) => !header.includes(c));
  if (missing.length) {
    return { rows: [], error: `The first row must name the columns. Missing: ${missing.join(", ")}. Download the template to see the layout.` };
  }
  if (table.length < 2) return { rows: [], error: "The file has no rows under the header." };
  if (table.length - 1 > MAX_IMPORT_ROWS) return { rows: [], error: `Upload at most ${MAX_IMPORT_ROWS} startups at a time.` };
  const get = (r: string[], c: ImportColumn) => {
    const i = header.indexOf(c);
    return i === -1 ? "" : (r[i] ?? "").trim();
  };
  return {
    rows: table.slice(1).map((r, i) => ({
      line: i + 2,
      startup_name: get(r, "startup_name"),
      founder_name: get(r, "founder_name"),
      founder_email: get(r, "founder_email").toLowerCase(),
      sector: get(r, "sector"),
      website: get(r, "website"),
      founded_year: get(r, "founded_year"),
      skip: false,
    })),
    error: null,
  };
}

/** "example.org" or "https://example.org/x" → "https://…"; null when it is not a web address. Empty stays empty. */
export function normaliseWebsite(raw: string): string | null {
  const s = raw.trim();
  if (!s) return "";
  const withScheme = /^https?:\/\//i.test(s) ? s : `https://${s}`;
  try {
    const u = new URL(withScheme);
    if (!/^https?:$/.test(u.protocol) || !u.hostname.includes(".") || /\s/.test(s)) return null;
    return u.href.replace(/\/$/, "");
  } catch {
    return null;
  }
}

/** A four-digit year from 1900 to this year; null when it is not one. Empty stays empty. */
export function normaliseYear(raw: string, thisYear: number): number | "" | null {
  const s = raw.trim();
  if (!s) return "";
  if (!/^\d{4}$/.test(s)) return null;
  const y = Number(s);
  return y >= 1900 && y <= thisYear ? y : null;
}

const key = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

/**
 * One status per row, in this order of importance: skipped, missing field, invalid email, invalid
 * value, duplicate, ok. A duplicate is a founder email or startup name already used by an earlier
 * row that is not skipped, or already in the program; the first use is the one kept.
 */
export function checkRows(
  rows: ImportRow[],
  existing: { startupNames: string[]; founderEmails: string[] },
  thisYear: number,
): CheckedRow[] {
  const names = new Set(existing.startupNames.map(key));
  const emails = new Set(existing.founderEmails.map(key));
  const takenNames = new Set<string>();
  const takenEmails = new Set<string>();
  return rows.map((r) => {
    const out = (status: RowStatus, detail: string): CheckedRow => ({ ...r, status, detail });
    if (r.skip) return out("skipped", "Left out of the import.");
    const blank = REQUIRED_COLUMNS.filter((c) => !r[c].trim());
    if (blank.length) return out("missing_field", `Add the ${blank.map((c) => LABEL[c]).join(" and ")}.`);
    const email = checkEmail(r.founder_email);
    if (!email.ok) return out("invalid_email", email.error);
    const long = (["startup_name", "founder_name", "sector"] as const).find((c) => r[c].length > MAX_TEXT);
    if (long) return out("invalid_value", `The ${LABEL[long]} is longer than ${MAX_TEXT} characters.`);
    if (normaliseWebsite(r.website) === null) return out("invalid_value", "The website is not a web address.");
    if (normaliseYear(r.founded_year, thisYear) === null) return out("invalid_value", `The founded year must be a year from 1900 to ${thisYear}.`);
    const n = key(r.startup_name), e = email.email;
    if (names.has(n)) return out("duplicate", "A startup with this name is already in the program.");
    if (emails.has(e)) return out("duplicate", "This founder is already in the program.");
    if (takenNames.has(n)) return out("duplicate", "The same startup name is on an earlier row.");
    if (takenEmails.has(e)) return out("duplicate", "The same founder email is on an earlier row.");
    takenNames.add(n);
    takenEmails.add(e);
    return out("ok", "Ready to import.");
  });
}

/** How many rows have each status. */
export function countStatuses(rows: CheckedRow[]): Record<RowStatus, number> {
  const counts: Record<RowStatus, number> = { ok: 0, duplicate: 0, invalid_email: 0, missing_field: 0, invalid_value: 0, skipped: 0 };
  for (const r of rows) counts[r.status]++;
  return counts;
}

/** What is sent on confirm: only rows that are OK, with tidy values. */
export function importPayload(rows: CheckedRow[], thisYear: number) {
  return rows
    .filter((r) => r.status === "ok")
    .map((r) => ({
      line: r.line,
      name: r.startup_name.trim(),
      sector: r.sector.trim() || null,
      website: normaliseWebsite(r.website) || null,
      founded_year: normaliseYear(r.founded_year, thisYear) || null,
      founder_email: checkEmail(r.founder_email).ok ? r.founder_email.trim().toLowerCase() : "",
      founder_name: r.founder_name.trim(),
    }));
}
