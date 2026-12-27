import { describe, expect, it } from "vitest";
import { checkReason, describeAccess, hasRecentAccess, NOTE_MAX, rememberAccess, REMEMBER_MS } from "./access";
import { auditIds, dayRange, describeAudit, emptyNames, idsToResolve, type AuditRow, type Names } from "./audit";

const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ADMIN = U(1), PERSON = U(2), TENANT = U(3), PROGRAM = U(4), STARTUP = U(5);

const names: Names = {
  people: new Map([[ADMIN, "Gangothri"], [PERSON, "Priya"]]),
  tenants: new Map([[TENANT, "Sample incubator"]]),
  programs: new Map([[PROGRAM, "Program X"]]),
  startups: new Map([[STARTUP, "Startup A"]]),
};

const row = (r: Partial<AuditRow>): AuditRow => ({
  id: 1, at: "2026-12-16T10:00:00Z", actor: ADMIN, action: "INSERT", table_name: "programs", row_id: null,
  tenant_id: TENANT, old_row: null, new_row: null, ...r,
});

describe("describeAudit", () => {
  it("names who did what, to what, where", () => {
    expect(describeAudit(row({ action: "DELETE", row_id: PROGRAM }), names)).toBe("Gangothri deleted program Program X in Sample incubator.");
    expect(describeAudit(row({ action: "delete_startup", table_name: "startups", row_id: STARTUP }), names)).toBe(
      "Gangothri deleted startup Startup A in Sample incubator.",
    );
  });
  it("describes Remove founder from its ids alone", () => {
    const r = row({ action: "remove_founder", table_name: "startup_members", row_id: PERSON, new_row: { ids: { startup_id: STARTUP, user_id: PERSON } } });
    expect(describeAudit(r, names)).toBe("Gangothri removed Priya as a founder of Startup A (Remove founder) in Sample incubator.");
    expect(idsToResolve([r])).toMatchObject({ people: [ADMIN, PERSON], startups: [STARTUP] });
  });
  it("records invitations by person, with the outcome, never an address", () => {
    const text = describeAudit(row({ action: "invite_founder_sent", table_name: "profiles", row_id: PERSON }), names);
    expect(text).toBe("Gangothri invited Priya as a founder in Sample incubator; the email was sent.");
    expect(text).not.toMatch(/@/);
  });
  it("describes exports and downloads", () => {
    expect(describeAudit(row({ action: "export_cohort_csv", row_id: PROGRAM }), names)).toBe(
      "Gangothri downloaded the cohort CSV of Program X in Sample incubator.",
    );
    expect(describeAudit(row({ action: "export_startup", table_name: "startups", row_id: STARTUP }), names)).toBe(
      "Gangothri exported all data of Startup A in Sample incubator.",
    );
    expect(describeAudit(row({ action: "report_download", table_name: "reports", row_id: U(9), new_row: { ids: { program_id: PROGRAM } } }), names)).toBe(
      "Gangothri downloaded a stored PDF report from Program X in Sample incubator.",
    );
  });
  it("describes role changes and founders from the kept ids", () => {
    expect(describeAudit(row({ table_name: "program_managers", row_id: PERSON, new_row: { ids: { program_id: PROGRAM, user_id: PERSON } } }), names)).toBe(
      "Gangothri made Priya a manager of Program X in Sample incubator.",
    );
    expect(describeAudit(row({ table_name: "startup_members", row_id: PERSON, new_row: { ids: { startup_id: STARTUP, user_id: PERSON } } }), names)).toBe(
      "Gangothri added Priya as a founder of Startup A in Sample incubator.",
    );
    expect(describeAudit(row({ table_name: "platform_admins", tenant_id: null, row_id: PERSON, new_row: { ids: { user_id: PERSON } } }), names)).toBe(
      "Gangothri made Priya a Merstra admin.",
    );
  });
  it("says a checkpoint was opened or closed, and lists changed columns elsewhere", () => {
    expect(describeAudit(row({ action: "UPDATE", table_name: "checkpoint_windows", row_id: PROGRAM, new_row: { ids: { program_id: PROGRAM }, columns: ["is_open"] } }), names)).toBe(
      "Gangothri opened or closed a checkpoint for Program X in Sample incubator.",
    );
    expect(describeAudit(row({ action: "UPDATE", row_id: PROGRAM, new_row: { ids: { id: PROGRAM }, columns: ["end_date", "name"] } }), names)).toBe(
      "Gangothri changed program Program X in Sample incubator (end_date, name).",
    );
  });
  it("describes consent by the person it belongs to", () => {
    expect(describeAudit(row({ actor: PERSON, table_name: "consents", tenant_id: null, row_id: PERSON }), names)).toBe("Priya gave their consent.");
  });
  it("describes a consent history row by its person, without saying which choice (the audit row keeps ids only)", () => {
    const event = row({ actor: PERSON, table_name: "consent_events", tenant_id: null, row_id: U(90), new_row: { ids: { id: U(90), user_id: PERSON } } });
    expect(describeAudit(event, names)).toBe("Priya recorded a consent choice.");
    expect(describeAudit({ ...event, action: "DELETE" }, names)).toBe("The consent history of Priya was removed.");
  });
  it("falls back to plain words for deleted things and server actions", () => {
    expect(describeAudit(row({ actor: null, action: "DELETE", row_id: U(77), tenant_id: U(78) }), emptyNames())).toBe(
      "PAVE deleted a deleted program in a deleted organisation.",
    );
  });
  it("never repeats values from an older full-copy row, only its ids", () => {
    const old = row({
      action: "INSERT", table_name: "overrides", row_id: U(9),
      new_row: { id: U(9), checkpoint_id: U(10), justification: "Signed pilot agreement seen", manager_stage: 3 },
    });
    expect(auditIds(old)).toEqual({ id: U(9), checkpoint_id: U(10) });
    const text = describeAudit(old, names);
    expect(text).toBe("Gangothri created a score override in Sample incubator.");
    expect(text).not.toMatch(/Signed pilot|3/);
  });
});

describe("idsToResolve", () => {
  it("collects every id that needs a name", () => {
    const r = idsToResolve([
      row({ table_name: "startup_members", row_id: PERSON, new_row: { ids: { startup_id: STARTUP, user_id: PERSON } } }),
      row({ action: "export_cohort_csv", row_id: PROGRAM }),
    ]);
    expect(r.people.sort()).toEqual([ADMIN, PERSON].sort());
    expect(r.startups).toEqual([STARTUP]);
    expect(r.programs).toEqual([PROGRAM]);
    expect(r.tenants).toEqual([TENANT]);
  });
});

describe("dayRange", () => {
  it("covers whole days, inclusive of the end day", () => {
    const r = dayRange("2026-12-01", "2026-12-01");
    expect(new Date(r.lt!).getTime() - new Date(r.gte!).getTime()).toBe(24 * 3600 * 1000);
    expect(dayRange("", "nonsense")).toEqual({ gte: null, lt: null });
  });
});

describe("checkReason", () => {
  it("accepts a listed reason with or without a note", () => {
    expect(checkReason("support_request", "")).toBeNull();
    expect(checkReason("data_quality", "duplicate entries")).toBeNull();
  });
  it("needs a reason from the list", () => {
    expect(checkReason(null, "")).toBe("Choose a reason.");
    expect(checkReason("curiosity", "")).toBe("Choose a reason.");
  });
  it("needs a note for Other, and a blank note is no note", () => {
    expect(checkReason("other", "   ")).toMatch(/note/);
    expect(checkReason("other", "asked by the program lead")).toBeNull();
  });
  it("limits the note to 140 characters after trimming", () => {
    expect(checkReason("other", ` ${"x".repeat(NOTE_MAX)} `)).toBeNull();
    expect(checkReason("other", "x".repeat(NOTE_MAX + 1))).toMatch(/140/);
  });
});

describe("remembering a reason for 30 minutes", () => {
  const memory = () => {
    const m = new Map<string, string>();
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
  };
  it("covers the same startup for 30 minutes, then asks again", () => {
    const store = memory();
    const t0 = 1_000_000;
    expect(hasRecentAccess("s1", t0, store)).toBe(false);
    rememberAccess("s1", t0, store);
    expect(hasRecentAccess("s1", t0 + REMEMBER_MS - 1, store)).toBe(true);
    expect(hasRecentAccess("s1", t0 + REMEMBER_MS, store)).toBe(false);
    expect(hasRecentAccess("s2", t0, store)).toBe(false);
  });
  it("ignores a damaged store", () => {
    const store = memory();
    store.setItem("pave.adminAccess", "{not json");
    expect(hasRecentAccess("s1", 0, store)).toBe(false);
    rememberAccess("s1", 5, store);
    expect(hasRecentAccess("s1", 6, store)).toBe(true);
  });
});

describe("describeAccess", () => {
  it("reads as a sentence with the reason and note", () => {
    expect(
      describeAccess(
        { id: 1, admin_user_id: ADMIN, startup_id: STARTUP, tenant_id: TENANT, reason_code: "other", note: "asked by the program lead", created_at: "" },
        names,
      ),
    ).toBe("Gangothri opened Startup A in Sample incubator: Other (asked by the program lead).");
  });
});
