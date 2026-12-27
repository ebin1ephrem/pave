import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { ProgramRow } from "@/ops/api";
import { checkProgramDetails, MAX_PROGRAM_NAME, parseSectorTags } from "@/ops/programs";
import { ProgramDetailsEdit } from "./program-details-form";

const PROGRAM: ProgramRow = { id: "p1", name: "Spring Cohort", start_date: "2027-01-01", end_date: "2027-06-30", sector_tags: ["agritech", "medtech"], status: "active", managers: [] };
const render = (open: boolean) => {
  const save = vi.fn(async () => undefined);
  return { html: renderToStaticMarkup(<ProgramDetailsEdit program={PROGRAM} onSaved={() => undefined} save={save} initialOpen={open} />), save };
};
const ok = { name: "Spring Cohort", startDate: "2027-01-01", endDate: "2027-06-30", tags: "" };

describe("customer admin: edit program details", () => {
  it("starts as one Edit details button", () => {
    const { html } = render(false);
    expect(html).toMatch(/<button[^>]*>Edit details<\/button>/);
    expect(html).not.toContain("<form");
  });

  it("offers name, start date, end date and sector tags, each labelled and filled in", () => {
    const { html } = render(true);
    for (const [field, label] of [["name", "Program name"], ["startDate", "Start date"], ["endDate", "End date"], ["tags", "Sector tags"]]) {
      expect(html).toMatch(new RegExp(`<label[^>]*for="[^"]+-${field}"[^>]*>${label}</label>`));
    }
    expect(html).toContain('value="Spring Cohort"');
    expect(html).toContain('value="2027-01-01"');
    expect(html).toContain('value="2027-06-30"');
    expect(html).toContain('value="agritech, medtech"');
    expect(html).toContain(`maxLength="${MAX_PROGRAM_NAME}"`);
  });

  it("never offers status, organisation or delete", () => {
    for (const open of [false, true]) {
      const { html } = render(open);
      expect(html).not.toMatch(/Status|Organisation|Delete|Move program|<select/);
    }
  });

  it("sends nothing on render", () => {
    expect(render(true).save).not.toHaveBeenCalled();
  });
});

describe("program details validation", () => {
  it("accepts a complete form", () => {
    expect(checkProgramDetails(ok)).toEqual({});
  });
  it("requires a name and limits its length", () => {
    expect(checkProgramDetails({ ...ok, name: "  " }).name).toBe("Enter a program name");
    expect(checkProgramDetails({ ...ok, name: "x".repeat(MAX_PROGRAM_NAME) }).name).toBeUndefined();
    expect(checkProgramDetails({ ...ok, name: "x".repeat(MAX_PROGRAM_NAME + 1) }).name).toBe(`The program name is too long (${MAX_PROGRAM_NAME} characters at most)`);
  });
  it("refuses an end date before the start date, and allows the same day", () => {
    expect(checkProgramDetails({ ...ok, endDate: "2026-12-31" }).endDate).toBe("The end date (31 Dec 2026) is before the start date (1 Jan 2027)");
    expect(checkProgramDetails({ ...ok, endDate: "2027-01-01" }).endDate).toBeUndefined();
  });
  it("requires real dates", () => {
    expect(checkProgramDetails({ ...ok, startDate: "" }).startDate).toBe("Choose a start date");
    expect(checkProgramDetails({ ...ok, endDate: "2027-02-30" }).endDate).toBe("Enter a real end date");
  });
  it("reads sector tags the same way as New program", () => {
    expect(parseSectorTags(" Agritech, medtech ,agritech,, ")).toEqual(["agritech", "medtech"]);
  });
});
