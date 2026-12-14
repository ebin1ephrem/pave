// Data calls for /admin/audit and the admin access prompt. The access rules decide what comes back:
// a Merstra admin reads every audit row and the whole access log; nobody else reads the access log.
import { supabase } from "@/lib/supabase";
import type { AccessRow, ReasonCode } from "./access";
import { dayRange, emptyNames, idsToResolve, PAGE_SIZE, type AuditFilters, type AuditRow, type Names } from "./audit";

function db() {
  if (!supabase) throw new Error("PAVE is not connected to its database.");
  return supabase;
}

async function nameMap(table: "profiles" | "tenants" | "programs" | "startups", nameColumn: string, ids: string[]): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map();
  const { data, error } = await db().from(table).select(`id, ${nameColumn}`).in("id", ids);
  if (error) throw new Error(error.message);
  return new Map(((data ?? []) as unknown as Record<string, string>[]).map((r) => [r.id!, r[nameColumn] || "Name not given"]));
}

/** Names for the ids on one page. Deleted things simply have no name and read as "a deleted …". */
export async function resolveNames(ids: { people: string[]; tenants: string[]; programs: string[]; startups: string[] }): Promise<Names> {
  const names = emptyNames();
  const [people, tenants, programs, startups] = await Promise.all([
    nameMap("profiles", "full_name", ids.people),
    nameMap("tenants", "name", ids.tenants),
    nameMap("programs", "name", ids.programs),
    nameMap("startups", "name", ids.startups),
  ]);
  return { ...names, people, tenants, programs, startups };
}

/** People whose name contains the text, for the "who" filter. */
export async function findPeople(text: string): Promise<string[]> {
  const q = text.trim().replace(/[%_,()]/g, " ");
  if (!q) return [];
  const { data, error } = await db().from("profiles").select("id").ilike("full_name", `%${q}%`).limit(200);
  if (error) throw new Error(error.message);
  return (data ?? []).map((r) => r.id as string);
}

export interface AuditPage {
  rows: AuditRow[];
  names: Names;
  total: number;
}

/** One page of the audit log, newest first. */
export async function loadAuditPage(filters: AuditFilters, page: number): Promise<AuditPage> {
  if (filters.actors && filters.actors.length === 0) return { rows: [], names: emptyNames(), total: 0 };
  let q = db()
    .from("audit_log")
    .select("id, at, actor, action, table_name, row_id, tenant_id, old_row, new_row", { count: "exact" })
    .order("at", { ascending: false })
    .order("id", { ascending: false });
  if (filters.actors) q = q.in("actor", filters.actors);
  if (filters.action) q = q.eq("action", filters.action);
  if (filters.table) q = q.eq("table_name", filters.table);
  const { gte, lt } = dayRange(filters.from, filters.to);
  if (gte) q = q.gte("at", gte);
  if (lt) q = q.lt("at", lt);
  const { data, error, count } = await q.range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1);
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as AuditRow[];
  return { rows, names: await resolveNames(idsToResolve(rows)), total: count ?? 0 };
}

export interface AccessPage {
  rows: AccessRow[];
  names: Names;
  total: number;
}

export async function loadAccessPage(filters: { admins: string[] | null; from: string; to: string }, page: number): Promise<AccessPage> {
  if (filters.admins && filters.admins.length === 0) return { rows: [], names: emptyNames(), total: 0 };
  let q = db()
    .from("admin_access_log")
    .select("id, admin_user_id, startup_id, tenant_id, reason_code, note, created_at", { count: "exact" })
    .order("created_at", { ascending: false })
    .order("id", { ascending: false });
  if (filters.admins) q = q.in("admin_user_id", filters.admins);
  const { gte, lt } = dayRange(filters.from, filters.to);
  if (gte) q = q.gte("created_at", gte);
  if (lt) q = q.lt("created_at", lt);
  const { data, error, count } = await q.range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1);
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as AccessRow[];
  const names = await resolveNames({
    people: [...new Set(rows.map((r) => r.admin_user_id))],
    tenants: [...new Set(rows.map((r) => r.tenant_id))],
    programs: [],
    startups: [...new Set(rows.map((r) => r.startup_id))],
  });
  return { rows, names, total: count ?? 0 };
}

/** The startup behind an enrollment, with its name, for the access prompt. */
export async function startupOfEnrollment(enrollmentId: string): Promise<{ id: string; name: string } | null> {
  const { data, error } = await db().from("enrollments").select("startup_id, startups(name)").eq("id", enrollmentId).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;
  const row = data as unknown as { startup_id: string; startups: { name: string } | null };
  return { id: row.startup_id, name: row.startups?.name ?? "this startup" };
}

/** Records why a Merstra admin is opening a startup's data (public.open_startup_as_admin). */
export async function openStartupAsAdmin(startupId: string, reason: ReasonCode, note: string): Promise<void> {
  const { error } = await db().rpc("open_startup_as_admin", { _startup: startupId, _reason_code: reason, _note: note.trim() || null });
  if (error) throw new Error(error.message);
}
