import { describe, expect, it } from "vitest";
import type { EmailResult } from "./api";
import {
  addMonths,
  checkProgramForm,
  firstErrorField,
  formatIsoDate,
  inviteManagers,
  inviteRowFrom,
  isIsoDate,
  programDateWarnings,
  savedDateMismatch,
  todayIso,
  MAX_MANAGERS_PER_PROGRAM,
  parseEmailList,
  parseSectorTags,
  planManagerInvites,
  summariseInvites,
  type NewProgramForm,
} from "./programs";

const form: NewProgramForm = { tenantId: "t1", name: "Cohort 5", startDate: "2027-01-10", endDate: "2027-06-30", tags: "", managers: "" };

describe("parseSectorTags", () => {
  it("trims, lowercases and drops repeats and blanks", () => {
    expect(parseSectorTags(" Agritech, medtech,,AGRITECH , ")).toEqual(["agritech", "medtech"]);
  });
});

describe("parseEmailList", () => {
  it("splits on commas, semicolons, spaces and new lines, lowercases and drops repeats", () => {
    expect(parseEmailList("A@example.org, b@example.org;c@example.org\n a@EXAMPLE.org  d@example.org")).toEqual([
      "a@example.org",
      "b@example.org",
      "c@example.org",
      "d@example.org",
    ]);
    expect(parseEmailList("  \n ")).toEqual([]);
  });
  it("keeps addresses it cannot judge, so the server's check reports them", () => {
    expect(parseEmailList("not-an-email, x@gmial.com")).toEqual(["not-an-email", "x@gmial.com"]);
  });
});

describe("checkProgramForm", () => {
  it("accepts a complete form, with or without managers", () => {
    expect(checkProgramForm(form)).toEqual({});
    expect(checkProgramForm({ ...form, managers: "a@example.org" })).toEqual({});
  });
  it("gives each missing required field its own message", () => {
    expect(checkProgramForm({ ...form, tenantId: "", name: " ", startDate: "", endDate: "" })).toEqual({
      tenantId: "Choose an organisation",
      name: "Enter a program name",
      startDate: "Choose a start date",
      endDate: "Choose an end date",
    });
    expect(checkProgramForm({ ...form, name: "x".repeat(201) })).toEqual({ name: expect.stringMatching(/too long/) });
  });
  it("refuses an end date before the start date, and accepts the same day", () => {
    expect(checkProgramForm({ ...form, endDate: "2027-01-09" })).toEqual({
      endDate: "The end date (9 Jan 2027) is before the start date (10 Jan 2027)",
    });
    expect(checkProgramForm({ ...form, endDate: form.startDate })).toEqual({});
  });
  it("refuses dates that are not real calendar dates", () => {
    expect(checkProgramForm({ ...form, startDate: "2027-02-30" })).toEqual({ startDate: "Enter a real start date" });
    expect(checkProgramForm({ ...form, endDate: "30/06/2027" })).toEqual({ endDate: "Enter a real end date" });
  });
  it("stays within the invitation rate limit", () => {
    const many = (n: number) => Array.from({ length: n }, (_, i) => `m${i}@example.org`).join("\n");
    expect(checkProgramForm({ ...form, managers: many(MAX_MANAGERS_PER_PROGRAM) })).toEqual({});
    expect(checkProgramForm({ ...form, managers: many(MAX_MANAGERS_PER_PROGRAM + 1) }).managers).toMatch(/at most 20/);
  });
});

describe("dates", () => {
  it("isIsoDate accepts real YYYY-MM-DD dates only", () => {
    expect(isIsoDate("2027-06-30")).toBe(true);
    expect(isIsoDate("2028-02-29")).toBe(true);
    expect(isIsoDate("2027-02-29")).toBe(false);
    expect(isIsoDate("2027-13-01")).toBe(false);
    expect(isIsoDate("2027-6-30")).toBe(false);
    expect(isIsoDate("")).toBe(false);
  });
  it("formatIsoDate spells the month out, so 30 Jun can never read as 30 Jan", () => {
    expect(formatIsoDate("2027-06-30")).toBe("30 Jun 2027");
    expect(formatIsoDate("2027-01-30")).toBe("30 Jan 2027");
    expect(formatIsoDate(null)).toBe("—");
  });
  it("formatIsoDate does not shift the day in any time zone", () => {
    // No Date in local time is involved, so the first and last day of a month stay put.
    expect(formatIsoDate("2027-07-01")).toBe("1 Jul 2027");
    expect(formatIsoDate("2027-12-31")).toBe("31 Dec 2027");
  });
  it("addMonths keeps within the month and crosses years", () => {
    expect(addMonths("2027-01-31", 1)).toBe("2027-02-28");
    expect(addMonths("2027-01-10", 24)).toBe("2029-01-10");
    expect(addMonths("2027-01-10", -12)).toBe("2026-01-10");
    expect(addMonths("2027-03-31", -13)).toBe("2026-02-28");
  });
  it("todayIso uses the local calendar day", () => {
    expect(todayIso(new Date(2027, 5, 30, 23, 59))).toBe("2027-06-30");
  });
  it("warns, without blocking, about a range over 24 months", () => {
    const today = "2027-01-01";
    expect(programDateWarnings("2027-01-10", "2029-01-10", today)).toEqual([]);
    expect(programDateWarnings("2027-01-10", "2029-01-11", today)).toEqual([expect.stringMatching(/more than 24 months/)]);
    expect(checkProgramForm({ ...form, startDate: "2027-01-10", endDate: "2031-01-10" })).toEqual({});
  });
  it("warns about a start date more than 12 months in the past", () => {
    const today = "2027-06-15";
    expect(programDateWarnings("2026-06-15", "2026-12-31", today)).toEqual([]);
    expect(programDateWarnings("2026-06-14", "2026-12-31", today)).toEqual([expect.stringMatching(/14 Jun 2026.*more than 12 months ago/)]);
  });
  it("gives no warnings while the dates are incomplete or the end is before the start", () => {
    expect(programDateWarnings("", "2027-01-01", "2027-01-01")).toEqual([]);
    expect(programDateWarnings("2027-01-10", "2020-01-01", "2027-01-01")).toEqual([]);
  });
});

describe("savedDateMismatch", () => {
  const entered = { startDate: "2027-01-10", endDate: "2027-06-30" };
  it("passes when the database kept exactly the dates entered", () => {
    expect(savedDateMismatch(entered, { start_date: "2027-01-10", end_date: "2027-06-30" })).toBeNull();
  });
  it("catches an end date entered as 30 Jun but saved as 30 Jan", () => {
    expect(savedDateMismatch(entered, { start_date: "2027-01-10", end_date: "2027-01-30" })).toBe(
      "The saved dates do not match what was entered: end date saved as 30 Jan 2027, entered as 30 Jun 2027.",
    );
  });
  it("catches a date that was not saved at all", () => {
    expect(savedDateMismatch(entered, { start_date: null, end_date: "2027-06-30" })).toMatch(/start date saved as —/);
  });
});

describe("firstErrorField", () => {
  it("picks the first field in screen order, not in the order the messages were added", () => {
    expect(firstErrorField({ endDate: "x", name: "y" })).toBe("name");
    expect(firstErrorField({ managers: "x", tenantId: "y" })).toBe("tenantId");
    expect(firstErrorField({})).toBeNull();
  });
});

describe("inviteRowFrom", () => {
  const r = (status: EmailResult["status"], detail: string | null = null): EmailResult[] => [{ to_email: "a@example.org", status, detail }];
  it("maps each outcome to sent, skipped or failed", () => {
    expect(inviteRowFrom("a@example.org", r("sent", "Sent through the email provider (brevo)"))).toEqual({
      email: "a@example.org",
      status: "sent",
      detail: "Sent through the email provider (brevo)",
    });
    expect(inviteRowFrom("a@example.org", r("skipped"))).toMatchObject({ status: "skipped", detail: expect.stringMatching(/No email provider/) });
    expect(inviteRowFrom("a@example.org", r("queued"))).toMatchObject({ status: "skipped", detail: expect.stringMatching(/daily email job/) });
    expect(inviteRowFrom("a@example.org", r("failed", "Email provider (resend) answered 422"))).toMatchObject({ status: "failed", detail: "Email provider (resend) answered 422" });
  });
  it("treats an empty answer as failed", () => {
    expect(inviteRowFrom("a@example.org", [])).toMatchObject({ status: "failed" });
  });
});

describe("inviteManagers", () => {
  it("invites each address in order and keeps going after a refusal", async () => {
    const asked: string[] = [];
    const seen: string[] = [];
    const rows = await inviteManagers(
      ["a@example.org", "x@gmial.com", "c@example.org"],
      async (email) => {
        asked.push(email);
        if (email === "x@gmial.com") throw new Error("Check the address: did you mean x@gmail.com?");
        return [{ to_email: email, status: email === "a@example.org" ? "sent" : "skipped", detail: null }];
      },
      (row) => seen.push(row.email),
    );
    expect(asked).toEqual(["a@example.org", "x@gmial.com", "c@example.org"]);
    expect(seen).toEqual(asked);
    expect(rows.map((r) => [r.email, r.status])).toEqual([
      ["a@example.org", "sent"],
      ["x@gmial.com", "failed"],
      ["c@example.org", "skipped"],
    ]);
    expect(rows[1]!.detail).toBe("Check the address: did you mean x@gmail.com?");
  });
});

describe("planManagerInvites", () => {
  it("needs at least one address and stays within the rate limit", () => {
    expect(planManagerInvites(" \n, ", [])).toEqual({ error: "Enter at least one email address" });
    const many = Array.from({ length: MAX_MANAGERS_PER_PROGRAM + 1 }, (_, i) => `m${i}@example.org`).join(",");
    expect(planManagerInvites(many, [])).toEqual({ error: "Add at most 20 managers at a time" });
  });
  it("invites new people and skips current managers, whatever the case", () => {
    expect(planManagerInvites("New@example.org, OLD@example.org; new@example.org", ["old@Example.org", null])).toEqual({
      toInvite: ["new@example.org"],
      skipped: [{ email: "old@example.org", status: "skipped", detail: "Already a manager of this program." }],
    });
  });
  it("passes addresses it cannot judge to the server, whose email check reports them", () => {
    expect(planManagerInvites("x@gmial.com", [])).toEqual({ toInvite: ["x@gmial.com"], skipped: [] });
  });
});

describe("summariseInvites", () => {
  it("counts each status", () => {
    expect(
      summariseInvites([
        { email: "a", status: "sent", detail: "" },
        { email: "b", status: "sent", detail: "" },
        { email: "c", status: "failed", detail: "" },
      ]),
    ).toBe("2 sent, 1 failed.");
    expect(summariseInvites([])).toBe("No managers to invite.");
  });
});
