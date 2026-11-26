import { describe, expect, it } from "vitest";
import { toCsv } from "./csv";

describe("toCsv", () => {
  it("quotes commas, quotes and newlines, and leaves numbers alone", () => {
    expect(toCsv([["a,b", 'say "hi"', "two\nlines", 3, -2, null]])).toBe('"a,b","say ""hi""","two\nlines",3,-2,\r\n');
  });
  it("stops a cell being run as a spreadsheet formula", () => {
    expect(toCsv([["=SUM(A1)", "+1 extra", "@cmd", "-x"]])).toBe("'=SUM(A1),'+1 extra,'@cmd,'-x\r\n");
  });
});
