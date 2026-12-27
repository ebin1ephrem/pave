import { describe, expect, it } from "vitest";
import { textToHtml } from "../../_shared/mailer";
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
    expect(r.subject).toBe("Reminder: Benchmark for Sample Venture is due on 31 Dec 2026");
    expect(r.text).toContain("The Benchmark assessment for Sample Venture in Sample Program is due on 31 Dec 2026.");
    expect(r.text).toContain("It saves as you go");
    expect(r.text).toContain(`Continue here: ${LINK}`);
  });

  it("3 days before: the existing wording, unchanged", () => {
    const r = reminder({ kind: "due_in_3" });
    expect(r.subject).toBe("Benchmark for Sample Venture is due on 31 Dec 2026");
    expect(r.text).toContain(
      "The Benchmark assessment for Sample Venture in Sample Program has not been submitted yet. It is due on 31 Dec 2026.",
    );
    expect(r.text).toContain(`Continue here: ${LINK}`);
  });

  it("rows queued before the kinds existed still get the 3-day wording", () => {
    expect(reminder()).toEqual(reminder({ kind: "due_in_3" }));
  });

  it("overdue: polite, no blame, says it is still open, with the due date and the link", () => {
    const r = reminder({ kind: "overdue" });
    expect(r.subject).toBe("Benchmark for Sample Venture was due on 31 Dec 2026");
    expect(r.text).toContain("was due on 31 Dec 2026 and has not been submitted yet.");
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
      expect(r.text.trimEnd().endsWith("PAVE, Venture Progression Assessment Framework\n© 2026 Merstra Foundation")).toBe(true);
    }
  });
});

const FOOTER = "PAVE, Venture Progression Assessment Framework\n© 2026 Merstra Foundation";
const ALL = ["invitation", "checkpoint_opened", "reminder", "evidence_requested", "checkpoint_reopened"];

describe("the Stop these reminders line", () => {
  const STOP = "https://app.example.org/unsubscribe#token=abc.def";

  it("is in every kind of reminder, just above the PAVE footer, when the link is given", () => {
    for (const kind of ["due_in_7", "due_in_3", "overdue"]) {
      const r = reminder({ kind, unsubscribe: STOP });
      expect(r.text).toContain(`\n\nStop these reminders: ${STOP}\n\n${FOOTER}`);
    }
  });

  it("is left out of a reminder sent without a link (the secret is missing)", () => {
    for (const unsubscribe of [undefined, null, "", "  "]) expect(reminder({ unsubscribe }).text).not.toContain("Stop these reminders");
  });

  it("is never in any other email, even if a link were given", () => {
    for (const t of ALL.filter((x) => x !== "reminder")) {
      const r = render(t, { ...base, link: "https://auth.example.org/once", unsubscribe: STOP }, undefined)!;
      expect(r.text).not.toContain("Stop these reminders");
      expect(r.text).not.toContain("unsubscribe");
    }
  });
});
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

  it("says the link works for 1 hour and how to get a new one from the sign-in page", () => {
    expect(invitation().text).toContain(
      "The sign-in link works for 1 hour. If it has expired, open the PAVE sign-in page at https://app.example.org/sign-in, enter this email address and press Send sign-in link.",
    );
    expect(invitation().text).not.toContain("send you a new invitation");
  });

  it("names the sign-in page in plain text, with no link, when the site address is missing", () => {
    for (const site of [null, "", "  ", undefined]) {
      const text = invitation(site === undefined ? { site: null } : { site }).text;
      const lines = text.split("\n");
      expect(lines).toContain("After that, sign in any time on the PAVE sign-in page with this email address.");
      expect(lines).toContain(
        "The sign-in link works for 1 hour. If it has expired, open the PAVE sign-in page, enter this email address and press Send sign-in link.",
      );
      expect(text).not.toContain("undefined");
      expect(text).not.toContain("null");
      expect(text).not.toMatch(/ at \/sign-in/);
    }
    const noSite = render("invitation", { name: "Asha Rao", role: "founder", inviter: "Ravi Menon", link: "https://auth.example.org/once" }, undefined)!;
    expect(noSite.text).not.toContain("undefined");
    expect(noSite.text).toContain("After that, sign in any time on the PAVE sign-in page with this email address.");
  });

  it("says how long the link lasts once, and keeps the paragraph in order", () => {
    const text = invitation().text;
    expect(text).toContain(
      "Open this link to sign in:\nhttps://auth.example.org/once\n\n" +
        "After that, sign in any time on the PAVE sign-in page at https://app.example.org/sign-in with this email address.\n\n" +
        "The sign-in link works for 1 hour.",
    );
    expect(text.match(/1 hour/g)).toHaveLength(1);
    expect(text).not.toContain("short time");
    expect(text).not.toContain("works once");
  });

  it("is the same for founders and managers, and keeps its subject and links", () => {
    for (const role of ["founder", "manager"]) {
      const r = invitation({ role });
      expect(r.subject).toBe("You have been invited to PAVE: Sample Venture");
      expect(r.text).toContain("https://auth.example.org/once");
      expect(r.text).toContain("sign in any time on the PAVE sign-in page at https://app.example.org/sign-in");
      expect(r.text).toContain("press Send sign-in link.");
    }
  });
});

const invitePayload = { role: "founder", context: "Sample Venture", inviter: "Sam", link: "https://auth.example.org/once" };
const mail = (t: string, name?: string | null) => render(t, { ...base, ...invitePayload, ...(name === undefined ? {} : { name }) }, undefined)!;

describe("greeting", () => {
  it("greets by first name in every email when the payload has the name", () => {
    for (const t of ALL) expect(mail(t, "Asha Rao").text.startsWith("Hello Asha,\n\n"), t).toBe(true);
  });

  it("says exactly Hello, when there is no name: missing, null, empty or only spaces", () => {
    for (const t of ALL) {
      for (const name of [undefined, null, "", "   ", "\t\n"]) {
        const text = mail(t, name).text;
        expect(text.startsWith("Hello,\n\n"), `${t} ${JSON.stringify(name)}`).toBe(true);
        expect(text).not.toMatch(/Hello (undefined|null|,)/);
      }
    }
  });

  it("never puts an email address in a greeting", () => {
    for (const t of ALL) {
      expect(mail(t, "asha@example.org").text.startsWith("Hello,\n\n"), t).toBe(true);
      expect(mail(t, "asha@example.org").text.split("\n")[0]).not.toContain("@");
    }
  });

  it("keeps the subject lines as they were, apart from the readable due date", () => {
    expect(mail("checkpoint_opened", "Asha").subject).toBe("Benchmark is open for Sample Venture");
    expect(mail("evidence_requested", "Asha").subject).toBe("Evidence requested for Sample Venture");
    expect(mail("checkpoint_reopened", "Asha").subject).toBe("Benchmark for Sample Venture has been reopened");
    expect(mail("invitation", "Asha").subject).toBe("You have been invited to PAVE: Sample Venture");
  });
});

describe("dates in emails", () => {
  it("writes every due date as day, short month and year, never as an ISO date", () => {
    for (const t of ["checkpoint_opened", "reminder"]) {
      for (const kind of ["due_in_7", "due_in_3", "overdue"]) {
        const r = render(t, { ...base, kind }, undefined)!;
        expect(`${r.subject}\n${r.text}`).toContain("31 Dec 2026");
        expect(`${r.subject}\n${r.text}`).not.toMatch(/\d{4}-\d{2}-\d{2}/);
      }
    }
  });

  it("keeps the unsubscribe line, the contact line and the links unchanged", () => {
    const r = render("reminder", { ...base, kind: "due_in_7", unsubscribe: "https://app.example.org/unsubscribe?t=abc" }, "PAVE <hello@example.org>")!;
    expect(r.text).toContain(`Continue here: ${LINK}`);
    expect(r.text).toContain("Questions? Write to hello@example.org.");
    expect(r.text).toContain("Stop these reminders: https://app.example.org/unsubscribe?t=abc");
  });
});

describe("links in the HTML part", () => {
  it("lists only the links each template adds", () => {
    expect(render("invitation", { ...base, ...invitePayload }, undefined)!.links).toEqual(["https://auth.example.org/once", "https://app.example.org/sign-in"]);
    for (const t of ["checkpoint_opened", "evidence_requested", "checkpoint_reopened"]) expect(render(t, base, undefined)!.links, t).toEqual([LINK]);
    for (const kind of ["due_in_7", "due_in_3", "overdue"]) expect(reminder({ kind }).links, kind).toEqual([LINK]);
    expect(reminder({ unsubscribe: "https://app.example.org/unsubscribe#token=t" }).links).toEqual([LINK, "https://app.example.org/unsubscribe#token=t"]);
  });

  it("never links a URL in a name, a startup or program name, or a manager's note", () => {
    const evil = "https://evil.example/login";
    for (const t of ["invitation", "checkpoint_opened", "reminder", "evidence_requested", "checkpoint_reopened"]) {
      const mail = render(t, { ...base, ...invitePayload, name: evil, startup: evil, program: evil, context: evil, inviter: evil, note: evil }, undefined)!;
      const html = textToHtml(mail.text, mail.links);
      expect(mail.text, t).toContain(evil);
      expect(html, t).not.toContain(`href="${evil}`);
      const hrefs = [...html.matchAll(/<a href="([^"]+)"/g)].map((m) => m[1]!.replaceAll("&amp;", "&"));
      expect(hrefs.length, t).toBeGreaterThan(0);
      for (const h of hrefs) expect(mail.links, `${t}: ${h}`).toContain(h);
    }
  });
});
