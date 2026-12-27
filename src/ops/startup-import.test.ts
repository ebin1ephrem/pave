import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseCsv } from "@/lib/csv";
import {
  checkRows,
  countStatuses,
  IMPORT_COLUMNS,
  IMPORT_TEMPLATE,
  importPayload,
  MAX_IMPORT_ROWS,
  normaliseWebsite,
  normaliseYear,
  notCsvReason,
  readImportCsv,
  type ImportRow,
} from "./startup-import";

const YEAR = 2026;
const none = { startupNames: [], founderEmails: [] };
const HEADER = IMPORT_COLUMNS.join(",");
const row = (over: Partial<ImportRow> = {}): ImportRow => ({
  line: 2,
  startup_name: "Alpha",
  founder_name: "Asha",
  founder_email: "asha@example.org",
  sector: "agritech",
  website: "",
  founded_year: "",
  skip: false,
  ...over,
});

describe("IMPORT_TEMPLATE", () => {
  it("has the six columns in order and a sample row that passes every check", () => {
    const table = parseCsv(IMPORT_TEMPLATE);
    expect(table[0]).toEqual(["startup_name", "founder_name", "founder_email", "sector", "website", "founded_year"]);
    const { rows } = readImportCsv(IMPORT_TEMPLATE);
    expect(checkRows(rows, none, YEAR).map((r) => r.status)).toEqual(["ok"]);
  });
});

describe("notCsvReason", () => {
  it("accepts a .csv file and refuses spreadsheets", () => {
    expect(notCsvReason("startups.CSV", "startup_name,")).toBeNull();
    expect(notCsvReason("startups.xlsx", "PK\u0003\u0004")).toMatch(/Save your spreadsheet as CSV first/);
    expect(notCsvReason("renamed.csv", "PK\u0003\u0004")).toMatch(/Save your spreadsheet as CSV first/);
    expect(notCsvReason("startups.numbers", "")).not.toBeNull();
  });
});

describe("readImportCsv", () => {
  it("matches columns by header in any order and case, ignores unknown ones, and numbers lines from the header", () => {
    const { rows, error } = readImportCsv("Founder_Email,STARTUP_NAME,notes\r\nA@Example.org , Alpha ,hello\n\nb@example.org,Beta,\n");
    expect(error).toBeNull();
    expect(rows).toEqual([
      expect.objectContaining({ line: 2, startup_name: "Alpha", founder_email: "a@example.org", website: "", skip: false }),
      expect.objectContaining({ line: 3, startup_name: "Beta", founder_email: "b@example.org" }),
    ]);
  });
  it("names the missing required columns", () => {
    expect(readImportCsv("name,email\nA,b@example.org").error).toMatch(/Missing: startup_name, founder_email/);
  });
  it("refuses an empty file, a header with no rows, and too many rows", () => {
    expect(readImportCsv("").error).toMatch(/empty/);
    expect(readImportCsv(`${HEADER}\n`).error).toMatch(/no rows/);
    const many = Array.from({ length: MAX_IMPORT_ROWS + 1 }, (_, i) => `S${i},F,f${i}@example.org,,,`).join("\n");
    expect(readImportCsv(`${HEADER}\n${many}`).error).toMatch(/at most 200/);
  });
  it("reads a file saved by Excel: byte-order mark, quoted commas, CRLF", () => {
    const { rows } = readImportCsv(`﻿${HEADER}\r\n"Acme, Inc.",Asha,a@example.org,,,\r\n`);
    expect(rows[0]!.startup_name).toBe("Acme, Inc.");
  });
});

describe("normaliseWebsite / normaliseYear", () => {
  it("adds https to a bare domain and refuses what is not a web address", () => {
    expect(normaliseWebsite("example.org")).toBe("https://example.org");
    expect(normaliseWebsite("http://example.org/x/")).toBe("http://example.org/x");
    expect(normaliseWebsite("")).toBe("");
    expect(normaliseWebsite("not a site")).toBeNull();
    expect(normaliseWebsite("localhost")).toBeNull();
    expect(normaliseWebsite("ftp://example.org")).toBeNull();
  });
  it("accepts a four-digit year from 1900 to this year", () => {
    expect(normaliseYear("2024", YEAR)).toBe(2024);
    expect(normaliseYear("", YEAR)).toBe("");
    expect(normaliseYear("1899", YEAR)).toBeNull();
    expect(normaliseYear("2027", YEAR)).toBeNull();
    expect(normaliseYear("24", YEAR)).toBeNull();
  });
});

describe("checkRows", () => {
  it("passes a complete row", () => {
    expect(checkRows([row()], none, YEAR)[0]).toMatchObject({ status: "ok" });
  });
  it("flags missing required fields by name", () => {
    expect(checkRows([row({ startup_name: " " })], none, YEAR)[0]).toMatchObject({ status: "missing_field", detail: "Add the startup name." });
    expect(checkRows([row({ startup_name: "", founder_email: "" })], none, YEAR)[0]!.detail).toBe("Add the startup name and founder email.");
  });
  it("uses the server's email check: format, throwaway domains and typos", () => {
    const [bad, typo, throwaway] = checkRows(
      [row({ founder_email: "asha-at-example.org" }), row({ line: 3, founder_email: "a@gmial.com" }), row({ line: 4, founder_email: "a@mailinator.com" })],
      none,
      YEAR,
    );
    expect(bad).toMatchObject({ status: "invalid_email", detail: "Enter a valid email address." });
    expect(typo).toMatchObject({ status: "invalid_email", detail: "Check the address: did you mean a@gmail.com?" });
    expect(throwaway).toMatchObject({ status: "invalid_email", detail: expect.stringMatching(/disposable/) });
  });
  it("accepts plus addresses and reserved test domains", () => {
    expect(checkRows([row({ founder_email: "someone+founderA@example.com" })], none, YEAR)[0]!.status).toBe("ok");
  });
  it("flags an invalid website or year without blocking other rows", () => {
    const out = checkRows([row({ website: "not a site" }), row({ line: 3, startup_name: "Beta", founder_email: "b@example.org", founded_year: "3000" })], none, YEAR);
    expect(out.map((r) => r.status)).toEqual(["invalid_value", "invalid_value"]);
  });
  it("keeps the first use of a name or email and marks later ones duplicate", () => {
    const out = checkRows(
      [row(), row({ line: 3, startup_name: "alpha ", founder_email: "b@example.org" }), row({ line: 4, startup_name: "Gamma", founder_email: "ASHA@example.org" })],
      none,
      YEAR,
    );
    expect(out.map((r) => [r.status, r.detail])).toEqual([
      ["ok", "Ready to import."],
      ["duplicate", "The same startup name is on an earlier row."],
      ["duplicate", "The same founder email is on an earlier row."],
    ]);
  });
  it("marks startups and founders already in the program as duplicates", () => {
    const out = checkRows([row(), row({ line: 3, startup_name: "Beta", founder_email: "b@example.org" })], { startupNames: ["ALPHA"], founderEmails: ["b@example.org"] }, YEAR);
    expect(out.map((r) => r.detail)).toEqual(["A startup with this name is already in the program.", "This founder is already in the program."]);
  });
  it("lets a skipped row free its name and email for a later row", () => {
    const out = checkRows([row({ skip: true }), row({ line: 3 })], none, YEAR);
    expect(out.map((r) => r.status)).toEqual(["skipped", "ok"]);
  });
  it("re-checks a row once the manager fixes it", () => {
    const rows = [row({ founder_email: "asha-at-example.org" })];
    expect(checkRows(rows, none, YEAR)[0]!.status).toBe("invalid_email");
    expect(checkRows([{ ...rows[0]!, founder_email: "asha@example.org" }], none, YEAR)[0]!.status).toBe("ok");
  });
});

describe("importPayload", () => {
  it("sends only OK rows, tidied", () => {
    const checked = checkRows(
      [row({ website: "alpha.example.org", founded_year: "2020", sector: " " }), row({ line: 3, startup_name: "" })],
      none,
      YEAR,
    );
    expect(importPayload(checked, YEAR)).toEqual([
      { line: 2, name: "Alpha", sector: null, website: "https://alpha.example.org", founded_year: 2020, founder_email: "asha@example.org", founder_name: "Asha" },
    ]);
  });
});

describe("docs/sample-startups-40.csv", () => {
  const { rows, error } = readImportCsv(readFileSync("docs/sample-startups-40.csv", "utf8"));
  const checked = checkRows(rows, none, YEAR);
  it("has 40 rows: 37 ready and the three planned bad rows", () => {
    expect(error).toBeNull();
    expect(rows).toHaveLength(40);
    expect(countStatuses(checked)).toEqual({ ok: 37, duplicate: 1, invalid_email: 1, missing_field: 1, invalid_value: 0, skipped: 0 });
  });
  it("uses reserved addresses except for the three internal test addresses", () => {
    const ok = checked.filter((r) => r.status === "ok").map((r) => r.founder_email);
    expect(ok.filter((e) => e.endsWith("@example.org"))).toHaveLength(34);
    expect(ok.filter((e) => /^[^@]+\+founder[abc]@merstra\.com$/.test(e))).toHaveLength(3);
  });
});
