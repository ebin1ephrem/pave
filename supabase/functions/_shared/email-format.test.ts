import { describe, expect, it } from "vitest";
import { emailDate, firstName, greetingLine } from "./email-format";

describe("emailDate", () => {
  it("writes a calendar date as day, short month and year", () => {
    expect(emailDate("2026-12-26")).toBe("26 Dec 2026");
    expect(emailDate("2027-01-05")).toBe("5 Jan 2027");
  });

  it("handles the last day of a month and of a year, and the first day after", () => {
    expect(emailDate("2026-11-30")).toBe("30 Nov 2026");
    expect(emailDate("2026-12-01")).toBe("1 Dec 2026");
    expect(emailDate("2026-12-31")).toBe("31 Dec 2026");
    expect(emailDate("2027-01-01")).toBe("1 Jan 2027");
    expect(emailDate("2028-02-29")).toBe("29 Feb 2028");
  });

  it("gives a timestamp's own calendar date, so no time zone can move the day", () => {
    expect(emailDate("2026-12-31T23:59:59Z")).toBe("31 Dec 2026");
    expect(emailDate("2026-12-31T23:30:00+05:30")).toBe("31 Dec 2026");
    expect(emailDate("2027-01-01 00:00:01+00")).toBe("1 Jan 2027");
    expect(emailDate("2026-12-21T10:00:00.000Z")).toBe("21 Dec 2026");
  });

  it("never returns an ISO date or a time", () => {
    for (const v of ["2026-12-26", "2026-12-26T08:00:00Z", "2026-12-26 08:00:00+00"]) {
      expect(emailDate(v)).not.toMatch(/\d{4}-\d{2}|T\d|:\d/);
    }
  });

  it("is empty for a missing date, and leaves text that is not a date as it is", () => {
    for (const v of [undefined, null, "", "   "]) expect(emailDate(v)).toBe("");
    expect(emailDate("soon")).toBe("soon");
    expect(emailDate("2026-02-30")).toBe("2026-02-30");
  });
});

describe("greetingLine", () => {
  it("greets by first name", () => {
    expect(greetingLine("Asha")).toBe("Hello Asha,\n\n");
    expect(greetingLine("Asha Rao")).toBe("Hello Asha,\n\n");
    expect(greetingLine("  Asha   Rao ")).toBe("Hello Asha,\n\n");
  });

  it("says exactly Hello, with no name, an empty string or only whitespace", () => {
    for (const name of [undefined, null, "", " ", "\t\n  "]) expect(greetingLine(name)).toBe("Hello,\n\n");
  });

  it("never greets with an email address or the words undefined or null", () => {
    expect(greetingLine("asha@example.org")).toBe("Hello,\n\n");
    expect(greetingLine("undefined")).toBe("Hello,\n\n");
    expect(greetingLine("null")).toBe("Hello,\n\n");
    expect(firstName("asha@example.org Rao")).toBeNull();
  });
});
