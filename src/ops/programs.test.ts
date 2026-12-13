import { describe, expect, it } from "vitest";
import type { EmailResult } from "./api";
import {
  checkProgramForm,
  firstErrorField,
  inviteManagers,
  inviteRowFrom,
  MAX_MANAGERS_PER_PROGRAM,
  parseEmailList,
  parseSectorTags,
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
    expect(checkProgramForm({ ...form, endDate: "2027-01-09" })).toEqual({ endDate: "The end date is before the start date" });
    expect(checkProgramForm({ ...form, endDate: form.startDate })).toEqual({});
  });
  it("stays within the invitation rate limit", () => {
    const many = (n: number) => Array.from({ length: n }, (_, i) => `m${i}@example.org`).join("\n");
    expect(checkProgramForm({ ...form, managers: many(MAX_MANAGERS_PER_PROGRAM) })).toEqual({});
    expect(checkProgramForm({ ...form, managers: many(MAX_MANAGERS_PER_PROGRAM + 1) }).managers).toMatch(/at most 20/);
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
