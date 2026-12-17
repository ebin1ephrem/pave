import { describe, expect, it } from "vitest";
import { CONTACT_FALLBACK, contactAddress, render } from "./templates";

const base = {
  startup: "Sample Venture",
  program: "Sample Program",
  checkpoint: "benchmark",
  due_date: "2026-12-31",
  site: "https://app.example.org",
};
const reminder = (extra: Record<string, string | null> = {}) => render("reminder", { ...base, ...extra }, undefined)!;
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

const FOOTER = "PAVE, the Venture Progression Assessment tool by Merstra.";
const ALL = ["invitation", "checkpoint_opened", "reminder", "evidence_requested", "checkpoint_reopened"];
const invitation = (extra: Record<string, string | null> = {}) =>
  render(
    "invitation",
    { name: "Asha Rao", role: "founder", context: "Sample Venture", inviter: "Ravi Menon", link: "https://auth.example.org/once", site: base.site, ...extra },
    undefined,
  )!;

describe("contact line", () => {
  it("every email says where to write, just above the unchanged footer", () => {
    for (const t of ALL) {
      const r = render(t, { ...base, name: "Asha Rao" }, "PAVE <team@example.org>")!;
      expect(r.text.endsWith(`\n\nQuestions? Write to team@example.org.\n\n${FOOTER}`), t).toBe(true);
      expect(r.text.match(/Questions\? Write to/g), t).toHaveLength(1);
    }
  });

  it("uses the sending address from EMAIL_FROM, with or without a display name", () => {
    expect(contactAddress("PAVE <team@example.org>")).toBe("team@example.org");
    expect(contactAddress('"PAVE by Merstra" <hello@example.org>')).toBe("hello@example.org");
    expect(contactAddress("  hello@example.org ")).toBe("hello@example.org");
  });

  it("falls back to the one constant when EMAIL_FROM is missing, malformed or a no-reply address", () => {
    for (const v of [undefined, null, "", "   ", "PAVE", "noreply@example.org", "no-reply@example.org", "PAVE <do-not-reply@example.org>", "donotreply@example.org"]) {
      expect(contactAddress(v), String(v)).toBe(CONTACT_FALLBACK);
    }
    expect(render("reminder", base, undefined)!.text).toContain(`Questions? Write to ${CONTACT_FALLBACK}.`);
  });

  it("does not change subjects or links", () => {
    const withSender = render("checkpoint_opened", base, "team@example.org")!;
    const without = render("checkpoint_opened", base, undefined)!;
    expect(withSender.subject).toBe(without.subject);
    expect(withSender.subject).toBe("Benchmark is open for Sample Venture");
    expect(withSender.text).toContain(`Start here: ${LINK}`);
  });
});

describe("invitation email", () => {
  it("greets the person by first name", () => {
    expect(invitation().text.startsWith("Hello Asha,\n\n")).toBe(true);
    expect(invitation({ name: "  Asha  " }).text.startsWith("Hello Asha,\n\n")).toBe(true);
  });

  it("still says just Hello when there is no name", () => {
    for (const name of [null, "", "   "]) expect(invitation({ name }).text.startsWith("Hello,\n\n")).toBe(true);
  });

  it("says what to do if the link has expired or does not work", () => {
    expect(invitation().text).toContain("If the link has expired or does not work, ask Ravi Menon to send you a new invitation.");
    expect(invitation({ inviter: null }).text).toContain("ask the person who invited you to send you a new invitation.");
    expect(invitation({ inviter: " " }).text).toContain("ask the person who invited you to send you a new invitation.");
  });

  it("is the same for founders and managers, and keeps its subject and links", () => {
    for (const role of ["founder", "manager"]) {
      const r = invitation({ role });
      expect(r.subject).toBe("You have been invited to PAVE: Sample Venture");
      expect(r.text).toContain("https://auth.example.org/once");
      expect(r.text).toContain("sign in any time at https://app.example.org/sign-in");
      expect(r.text).toContain("send you a new invitation.");
    }
  });
});

describe("greeting", () => {
  it("is added only where the payload has the person's name: the other emails start as before", () => {
    for (const t of ["checkpoint_opened", "reminder", "evidence_requested", "checkpoint_reopened"]) {
      expect(render(t, base, undefined)!.text.startsWith("Hello"), t).toBe(false);
    }
  });
});
