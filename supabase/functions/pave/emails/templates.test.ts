import { describe, expect, it } from "vitest";
import { render } from "./templates";

const base = {
  startup: "Sample Venture",
  program: "Sample Program",
  checkpoint: "benchmark",
  due_date: "2026-12-31",
  site: "https://app.example.org",
};
const reminder = (extra: Record<string, string | null> = {}) => render("reminder", { ...base, ...extra })!;
const LINK = "https://app.example.org/founder/assessment";

describe("reminder email", () => {
  it("7 days before: a short heads-up with the due date and the link", () => {
    const r = reminder({ kind: "due_in_7" });
    expect(r.subject).toBe("Reminder: Benchmark for Sample Venture is due on 2026-12-31");
    expect(r.text).toContain("The Benchmark assessment for Sample Venture in Sample Program is due on 2026-12-31.");
    expect(r.text).toContain("It saves as you go");
    expect(r.text).toContain(`Continue here: ${LINK}`);
  });

  it("3 days before: the existing wording, unchanged", () => {
    const r = reminder({ kind: "due_in_3" });
    expect(r.subject).toBe("Benchmark for Sample Venture is due on 2026-12-31");
    expect(r.text).toContain(
      "The Benchmark assessment for Sample Venture in Sample Program has not been submitted yet. It is due on 2026-12-31.",
    );
    expect(r.text).toContain(`Continue here: ${LINK}`);
  });

  it("rows queued before the kinds existed still get the 3-day wording", () => {
    expect(reminder()).toEqual(reminder({ kind: "due_in_3" }));
  });

  it("overdue: polite, no blame, says it is still open, with the due date and the link", () => {
    const r = reminder({ kind: "overdue" });
    expect(r.subject).toBe("Benchmark for Sample Venture was due on 2026-12-31");
    expect(r.text).toContain("was due on 2026-12-31 and has not been submitted yet.");
    expect(r.text).toContain("It is still open, and your answers so far are saved.");
    expect(r.text).toContain("let your program manager know");
    expect(r.text).toContain(`Continue here: ${LINK}`);
    expect(r.text).not.toMatch(/\b(late|failed|missed|urgent|penalt|immediately|must)\b/i);
  });

  it("uses Evaluation as the name in a Benchmark-only program, for every kind", () => {
    for (const kind of ["due_in_7", "due_in_3", "overdue"]) {
      const r = reminder({ kind, label: "Evaluation" });
      expect(r.subject).toContain("Evaluation for Sample Venture");
      expect(r.text).toContain("The Evaluation assessment");
    }
  });

  it("every kind is short and ends with the PAVE footer", () => {
    for (const kind of ["due_in_7", "due_in_3", "overdue"]) {
      const r = reminder({ kind });
      expect(r.text.length).toBeLessThan(500);
      expect(r.text.trimEnd().endsWith("PAVE, the Venture Progression Assessment tool by Merstra.")).toBe(true);
    }
  });
});
