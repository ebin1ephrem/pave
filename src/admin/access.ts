// Why a Merstra admin opens one startup's data (public.admin_access_log). The same rules are
// checked again by public.open_startup_as_admin.

export const REASONS = [
  { code: "support_request", label: "Support request" },
  { code: "security_check", label: "Security check" },
  { code: "data_quality", label: "Data quality" },
  { code: "research_review", label: "Research review" },
  { code: "other", label: "Other" },
] as const;

export type ReasonCode = (typeof REASONS)[number]["code"];

export const NOTE_MAX = 140;

export const REASON_LABEL: Record<string, string> = Object.fromEntries(REASONS.map((r) => [r.code, r.label]));

export function isReasonCode(v: unknown): v is ReasonCode {
  return typeof v === "string" && REASONS.some((r) => r.code === v);
}

/** Null when the reason can be recorded, else what to fix. The note is trimmed; an empty note is no note. */
export function checkReason(code: string | null, note: string): string | null {
  if (!isReasonCode(code)) return "Choose a reason.";
  const clean = note.trim();
  if (code === "other" && !clean) return "Add a short note for “Other”.";
  if (clean.length > NOTE_MAX) return `Keep the note to ${NOTE_MAX} characters (now ${clean.length}).`;
  return null;
}

/** How long one recorded reason covers the same startup in this browser session. */
export const REMEMBER_MS = 30 * 60 * 1000;
const KEY = "pave.adminAccess";

type Store = Pick<Storage, "getItem" | "setItem">;

function read(store: Store): Record<string, number> {
  try {
    const v = JSON.parse(store.getItem(KEY) ?? "{}") as unknown;
    return v && typeof v === "object" ? (v as Record<string, number>) : {};
  } catch {
    return {};
  }
}

/** True when a reason was recorded for this startup in this session less than 30 minutes ago. */
export function hasRecentAccess(startupId: string, now: number, store: Store): boolean {
  const at = read(store)[startupId];
  return typeof at === "number" && at <= now && now - at < REMEMBER_MS;
}

/** Remembers that a reason was recorded for this startup now; drops entries that have expired. */
export function rememberAccess(startupId: string, now: number, store: Store): void {
  const kept = Object.fromEntries(Object.entries(read(store)).filter(([, at]) => typeof at === "number" && now - at < REMEMBER_MS));
  kept[startupId] = now;
  store.setItem(KEY, JSON.stringify(kept));
}

export interface AccessRow {
  id: number;
  admin_user_id: string;
  startup_id: string;
  tenant_id: string;
  reason_code: string;
  note: string | null;
  created_at: string;
}

/** "Gangothri opened Startup A in Sample incubator: Data quality (checking a duplicate)." */
export function describeAccess(
  row: AccessRow,
  names: { people: Map<string, string>; startups: Map<string, string>; tenants: Map<string, string> },
): string {
  const who = names.people.get(row.admin_user_id) ?? "A removed user";
  const startup = names.startups.get(row.startup_id) ?? "a deleted startup";
  const tenant = names.tenants.get(row.tenant_id);
  const reason = REASON_LABEL[row.reason_code] ?? row.reason_code;
  return `${who} opened ${startup}${tenant ? ` in ${tenant}` : ""}: ${reason}${row.note ? ` (${row.note})` : ""}.`;
}
