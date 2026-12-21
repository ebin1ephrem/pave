// The admin audit screen: one plain sentence per audit row, with ids resolved to names.
// Raw old/new values are never shown. Rows written since migration 20261216120000 hold only ids and
// changed column names; for older rows only their id-shaped values are read, never anything else.

export interface AuditRow {
  id: number;
  at: string;
  actor: string | null;
  action: string;
  table_name: string;
  row_id: string | null;
  tenant_id: string | null;
  old_row: Record<string, unknown> | null;
  new_row: Record<string, unknown> | null;
}

export interface Names {
  people: Map<string, string>;
  tenants: Map<string, string>;
  programs: Map<string, string>;
  startups: Map<string, string>;
}

export const emptyNames = (): Names => ({ people: new Map(), tenants: new Map(), programs: new Map(), startups: new Map() });

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isId = (v: unknown): v is string => typeof v === "string" && UUID_RE.test(v);

/** The id-valued fields of a row, from either the new shape ({ids}) or an older full copy. Nothing else is read. */
export function auditIds(row: AuditRow): Record<string, string> {
  const out: Record<string, string> = {};
  const take = (o: unknown) => {
    if (!o || typeof o !== "object") return;
    for (const [k, v] of Object.entries(o as Record<string, unknown>)) if (isId(v)) out[k] = v;
  };
  for (const part of [row.old_row, row.new_row]) {
    if (!part) continue;
    if (part.ids && typeof part.ids === "object") take(part.ids);
    else take(part);
  }
  return out;
}

/** Column names an update changed (new-shape rows only). */
export function changedColumns(row: AuditRow): string[] {
  const c = row.new_row?.columns;
  return Array.isArray(c) ? c.filter((x): x is string => typeof x === "string") : [];
}

const PERSON_TABLES = new Set(["tenant_members", "program_managers", "startup_members", "platform_admins", "consents", "consent_events"]);

/** The person a row is about: the member, admin, consent-giver or invited user. */
export function subjectPerson(row: AuditRow): string | null {
  const ids = auditIds(row);
  if (row.action.startsWith("invite_")) return isId(row.row_id) ? row.row_id : null;
  if (PERSON_TABLES.has(row.table_name)) return ids.user_id ?? (isId(row.row_id) ? row.row_id : null);
  return null;
}

export function programOf(row: AuditRow): string | null {
  if (row.table_name === "programs" && isId(row.row_id)) return row.row_id;
  return auditIds(row).program_id ?? null;
}

export function startupOf(row: AuditRow): string | null {
  if (row.table_name === "startups" && isId(row.row_id)) return row.row_id;
  return auditIds(row).startup_id ?? null;
}

export function tenantOf(row: AuditRow): string | null {
  if (row.table_name === "tenants" && isId(row.row_id)) return row.row_id;
  return row.tenant_id ?? auditIds(row).tenant_id ?? null;
}

/** Every id the page needs a name for. */
export function idsToResolve(rows: AuditRow[]): { people: string[]; tenants: string[]; programs: string[]; startups: string[] } {
  const people = new Set<string>(), tenants = new Set<string>(), programs = new Set<string>(), startups = new Set<string>();
  for (const r of rows) {
    if (r.actor) people.add(r.actor);
    const p = subjectPerson(r);
    if (p) people.add(p);
    const t = tenantOf(r);
    if (t) tenants.add(t);
    const pr = programOf(r);
    if (pr) programs.add(pr);
    const s = startupOf(r);
    if (s) startups.add(s);
  }
  return { people: [...people], tenants: [...tenants], programs: [...programs], startups: [...startups] };
}

const TABLE_NOUN: Record<string, string> = {
  tenants: "an organisation",
  tenant_members: "a role",
  programs: "a program",
  program_managers: "a program manager",
  startups: "a startup",
  startup_members: "a founder",
  enrollments: "an enrollment",
  checkpoints: "a checkpoint",
  checkpoint_windows: "a checkpoint window",
  evidence: "evidence",
  scores: "a score",
  overrides: "a score override",
  comments: "a comment",
  plans: "a plan",
  plan_actions: "a plan action",
  reports: "a stored report",
  consents: "a consent record",
  consent_events: "a consent choice",
  platform_admins: "Merstra admin access",
};

export const TABLE_OPTIONS = Object.keys(TABLE_NOUN).sort();

export const ACTION_OPTIONS = [
  "INSERT",
  "UPDATE",
  "DELETE",
  "delete_startup",
  "remove_founder",
  "export_startup",
  "export_cohort_csv",
  "export_delta_csv",
  "export_gaps_csv",
  "report_download",
  ...(["founder", "manager", "customer_admin"] as const).flatMap((r) =>
    (["sent", "held", "skipped", "failed", "queued"] as const).map((s) => `invite_${r}_${s}`),
  ),
];

const ROLE_WORD: Record<string, string> = { founder: "a founder", manager: "a program manager", customer_admin: "a customer admin" };
const INVITE_OUTCOME: Record<string, string> = {
  sent: "the email was sent",
  held: "the email is held until someone presses Send invites",
  skipped: "no email was sent",
  failed: "the email failed",
  queued: "the email is queued",
};
const EXPORT_WHAT: Record<string, string> = {
  export_cohort_csv: "the cohort CSV",
  export_delta_csv: "the change CSV",
  export_gaps_csv: "the evidence-gap CSV",
};

/** One readable sentence for an audit row, e.g. "Gangothri deleted program X in Sample incubator." */
export function describeAudit(row: AuditRow, names: Names): string {
  const actor = row.actor ? (names.people.get(row.actor) ?? "A removed user") : "PAVE";
  const personId = subjectPerson(row);
  const person = personId ? (names.people.get(personId) ?? "a removed user") : "someone";
  const programId = programOf(row);
  const program = programId ? (names.programs.get(programId) ?? "a deleted program") : null;
  const startupId = startupOf(row);
  const startup = startupId ? (names.startups.get(startupId) ?? "a deleted startup") : null;
  const tenantId = tenantOf(row);
  const tenant = tenantId ? (names.tenants.get(tenantId) ?? "a deleted organisation") : null;
  const inT = tenant ? ` in ${tenant}` : "";
  // "program X" when the name is known, else "a deleted program" (no doubled noun).
  const programLabel = programId && names.programs.has(programId) ? `program ${program}` : "a deleted program";
  const startupLabel = startupId && names.startups.has(startupId) ? `startup ${startup}` : "a deleted startup";
  const tenantLabel = tenantId && names.tenants.has(tenantId) ? `organisation ${tenant}` : "a deleted organisation";
  const columns = changedColumns(row);
  const what = columns.length ? ` (${columns.join(", ")})` : "";
  const end = (s: string) => `${s}.`;

  const invite = /^invite_(founder|manager|customer_admin)_(sent|held|skipped|failed|queued)$/.exec(row.action);
  if (invite) return end(`${actor} invited ${person} as ${ROLE_WORD[invite[1]!]}${inT}; ${INVITE_OUTCOME[invite[2]!]}`);
  if (row.action in EXPORT_WHAT) return end(`${actor} downloaded ${EXPORT_WHAT[row.action]} of ${program ?? "a program"}${inT}`);
  if (row.action === "report_download") return end(`${actor} downloaded a stored PDF report from ${program ?? "a program"}${inT}`);
  if (row.action === "export_startup") return end(`${actor} exported all data of ${startup ?? "a startup"}${inT}`);
  if (row.action === "delete_startup") return end(`${actor} deleted ${startupLabel}${inT}`);
  if (row.action === "remove_founder") return end(`${actor} removed ${person} as a founder of ${startup ?? "a startup"} (Remove founder)${inT}`);

  const verb = row.action === "INSERT" ? "created" : row.action === "UPDATE" ? "changed" : row.action === "DELETE" ? "deleted" : row.action;
  switch (row.table_name) {
    case "programs":
      return end(`${actor} ${verb} ${programLabel}${inT}${what}`);
    case "startups":
      return end(`${actor} ${verb} ${startupLabel}${inT}${what}`);
    case "tenants":
      return end(`${actor} ${verb} ${tenantLabel}${what}`);
    case "tenant_members":
      if (row.action === "INSERT") return end(`${actor} gave ${person} a role${inT}`);
      if (row.action === "DELETE") return end(`${actor} removed ${person}'s role${inT}`);
      return end(`${actor} changed ${person}'s role${inT}${what}`);
    case "program_managers":
      if (row.action === "INSERT") return end(`${actor} made ${person} a manager of ${program ?? "a program"}${inT}`);
      if (row.action === "DELETE") return end(`${actor} removed ${person} as a manager of ${program ?? "a program"}${inT}`);
      break;
    case "startup_members":
      if (row.action === "INSERT") return end(`${actor} added ${person} as a founder of ${startup ?? "a startup"}${inT}`);
      if (row.action === "DELETE") return end(`${actor} removed ${person} as a founder of ${startup ?? "a startup"}${inT}`);
      break;
    case "platform_admins":
      if (row.action === "INSERT") return end(`${actor} made ${person} a Merstra admin`);
      if (row.action === "DELETE") return end(`${actor} removed ${person}'s Merstra admin access`);
      break;
    case "consents":
      if (row.action === "DELETE") return end(`The consent record of ${person} was removed`);
      return end(`${person} ${row.action === "INSERT" ? "gave" : "updated"} their consent`);
    case "consent_events":
      // The audit row keeps ids only; which purpose, and yes or no, is in the consent history itself.
      if (row.action === "DELETE") return end(`The consent history of ${person} was removed`);
      return end(`${person} recorded a consent choice`);
    case "checkpoint_windows":
      if (row.action === "UPDATE" && columns.includes("is_open")) return end(`${actor} opened or closed a checkpoint for ${program ?? "a program"}${inT}`);
      return end(`${actor} ${verb} a checkpoint window for ${program ?? "a program"}${inT}${what}`);
  }
  const noun = TABLE_NOUN[row.table_name] ?? `a ${row.table_name} record`;
  const about = startup ? ` for ${startup}` : program ? ` in ${program}` : "";
  return end(`${actor} ${verb} ${noun}${about}${inT}${what}`);
}

export interface AuditFilters {
  /** Actor ids to match; null = anyone. An empty list matches nobody (a name search that found no one). */
  actors: string[] | null;
  action: string;
  table: string;
  /** yyyy-mm-dd, inclusive, in the viewer's time zone. */
  from: string;
  to: string;
}

export const PAGE_SIZE = 50;

/** The time range for a from/to day pair: [start of `from`, start of the day after `to`). */
export function dayRange(from: string, to: string): { gte: string | null; lt: string | null } {
  const day = (s: string) => (/^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(`${s}T00:00:00`) : null);
  const f = day(from);
  const t = day(to);
  if (t) t.setDate(t.getDate() + 1);
  return { gte: f ? f.toISOString() : null, lt: t ? t.toISOString() : null };
}

/**
 * What the audit screen loads: the filters in force and a run number. Apply, Clear and "Try again"
 * each make a new query, so the screen loads again even when the filters did not change.
 */
export interface AuditQuery<F> {
  filters: F;
  run: number;
}

export const nextAuditQuery = <F>(q: AuditQuery<F>, filters: F): AuditQuery<F> => ({ filters: { ...filters }, run: q.run + 1 });
