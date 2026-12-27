import { describe, expect, it } from "vitest";
import { parseCsv, toCsv } from "./csv";

describe("parseCsv", () => {
  it("reads quoted fields, doubled quotes, CRLF and skips blank lines", () => {
    expect(parseCsv('a,b\r\n"Acme, Inc.","say ""hi"""\n\n1,2')).toEqual([["a", "b"], ["Acme, Inc.", 'say "hi"'], ["1", "2"]]);
  });
  it("drops a leading byte-order mark and keeps newlines inside quotes", () => {
    expect(parseCsv('﻿a\n"two\nlines"')).toEqual([["a"], ["two\nlines"]]);
  });
  it("reads back what toCsv writes", () => {
    const rows = [["a,b", 'say "hi"', "two\nlines", ""]];
    expect(parseCsv(toCsv(rows))).toEqual(rows);
  });
});

describe("toCsv", () => {
  it("quotes commas, quotes and newlines, and leaves numbers alone", () => {
    expect(toCsv([["a,b", 'say "hi"', "two\nlines", 3, -2, null]])).toBe('"a,b","say ""hi""","two\nlines",3,-2,\r\n');
  });
  it("stops a cell being run as a spreadsheet formula", () => {
    expect(toCsv([["=SUM(A1)", "+1 extra", "@cmd", "-x"]])).toBe("'=SUM(A1),'+1 extra,'@cmd,'-x\r\n");
  });
});
